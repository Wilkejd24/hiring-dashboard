import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Story 5.4 (E05-REQ-32..40, OKR-2, AD-29, INV-9): the decision readout, the
 * Send decision messages batch and its per-recipient results. Email goes to
 * the capture transport; refusals come from a mocked `sendEmail` for chosen
 * addresses. Tests never reach Resend.
 */

const email = vi.hoisted(() => ({ refuse: new Set<string>(), starts: [] as { to: string; at: number }[] }));

vi.mock("@/data/platform/email", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/data/platform/email")>();
  return {
    ...real,
    sendEmail: vi.fn(async (message: Parameters<typeof real.sendEmail>[0]) => {
      email.starts.push({ to: message.to, at: Date.now() });
      if (email.refuse.has(message.to)) throw new real.EmailRefusedError("validation_error");
      return real.sendEmail(message);
    }),
  };
});

const history = vi.hoisted(() => ({ failNext: false }));

vi.mock("@/data/hiring/history", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/data/hiring/history")>();
  return {
    ...real,
    appendHistoryTx: vi.fn(async (...args: Parameters<typeof real.appendHistoryTx>) => {
      if (history.failNext) {
        history.failNext = false;
        throw new Error("history write failed");
      }
      return real.appendHistoryTx(...args);
    }),
  };
});

const { listDecisionRecipients, listMessages, retryMessage, sendDecisionBatch, BATCH_TOO_BIG } = await import("@/data/access/messages");
const { getRole } = await import("@/data/access/roles");
const { withinBusinessDays } = await import("@/data/comms/business-days");
const { loggedContact, message } = await import("@/data/comms/schema");
const { STARTER_TEMPLATES } = await import("@/data/comms/starter-templates");
const { application, role } = await import("@/data/hiring/schema");
const { actorFor, addCandidateOk, addUser, auditEvents, clearEmails, nonIdDetails, openRole, ownerDb, readEmails, resetDatabase } = await import("./helpers");

const NOT_MOVING_FORWARD = STARTER_TEMPLATES.find((t) => t.name === "Not moving forward")!;
const APPLICATION_UPDATE = STARTER_TEMPLATES.find((t) => t.name === "Application update")!;
const WELCOME_ABOARD = STARTER_TEMPLATES.find((t) => t.name === "Welcome aboard")!;
const ZONE = "America/Chicago";
/** Friday Dec 11, 2026, 4:00 PM in Chicago (CST, UTC−6). */
const FRI = new Date("2026-12-11T22:00:00Z");
const ENUMS = new Set(["decision", "declined", "hired", "sending", "sent", "failed", "refused", "message.send"]);

type Actor = ReturnType<typeof actorFor>;

async function setup() {
  const hm = actorFor(await addUser({ email: "justin@example.org", name: "Justin Wilke", appRole: "hiring_manager" }));
  const chad = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  const r = await openRole(hm, "Youth Pastor");
  return { hm, chad, roleId: r.id };
}

async function decided(hm: Actor, roleId: string, name: string, outcome: "declined" | "hired" | "withdrew" | null, opts: { email?: string | null; at?: Date } = {}) {
  const address = opts.email === undefined ? `${name.split(" ")[0].toLowerCase()}@example.org` : opts.email;
  const id = await addCandidateOk(hm, roleId, address ? { name, email: address } : { name });
  if (outcome) await ownerDb().update(application).set({ outcome, outcomeReason: "Reason", decidedAt: opts.at ?? FRI }).where(eq(application.id, id));
  return id;
}

async function addMessage(applicationId: string, kind: "update" | "decision", status: "sent" | "failed" | "sending", at: Date) {
  const id = uuidv7();
  await ownerDb()
    .insert(message)
    .values({
      id,
      applicationId,
      kind,
      toEmail: "x@example.org",
      subject: "Hello",
      body: "Hi",
      status,
      idempotencyKey: id,
      sentAt: status === "sent" ? at : null,
      failure: status === "failed" ? "refused" : null,
      createdAt: at,
      updatedAt: at,
    });
  return id;
}

async function logDecision(applicationId: string, userId: string, on: string, isDecision = true) {
  await ownerDb().insert(loggedContact).values({ id: uuidv7(), applicationId, contactedOn: on, way: "phone", note: null, isDecision, loggedBy: userId });
}

async function fill(roleId: string) {
  await ownerDb().update(role).set({ status: "filled", attachmentCount: 0 }).where(eq(role.id, roleId));
}

const batch = (
  recipients: { applicationId: string; messageId?: string }[],
  text: { subject?: string; body?: string; outcome?: "declined" | "hired"; templateId?: string } = {},
) => ({
  outcome: text.outcome ?? "declined",
  templateId: text.templateId ?? NOT_MOVING_FORWARD.id,
  subject: text.subject ?? "Your application for {role title}",
  body: text.body ?? "Hi {first name},\n\nThank you. We chose someone else for {role title}.\n\n{sender name}",
  recipients: recipients.map((r) => ({ applicationId: r.applicationId, messageId: r.messageId ?? uuidv7() })),
});
const fast = { intervalMs: 0 };

async function screenOf(actor: Actor, roleId: string, now?: Date) {
  const screen = await listDecisionRecipients(actor, roleId, now);
  if (!screen || screen === "not_ended") throw new Error(`no screen: ${screen}`);
  return screen;
}

describe("withinBusinessDays (AD-29)", () => {
  it("decided Friday 4 PM: told next Friday 9 AM is within 5; the Monday after next is not", () => {
    expect(withinBusinessDays(FRI, new Date("2026-12-18T15:00:00Z"), 5, ZONE)).toBe(true);
    expect(withinBusinessDays(FRI, new Date("2026-12-21T15:00:00Z"), 5, ZONE)).toBe(false);
    // The end of the 5th business day, in Chicago (11:30 PM Friday is Saturday in UTC).
    expect(withinBusinessDays(FRI, new Date("2026-12-19T05:30:00Z"), 5, ZONE)).toBe(true);
    expect(withinBusinessDays(FRI, "2026-12-18", 5, ZONE)).toBe(true);
    expect(withinBusinessDays(FRI, "2026-12-21", 5, ZONE)).toBe(false);
  });

  it("the same day, and a time before the decision, are within; weekends don't count", () => {
    expect(withinBusinessDays(FRI, FRI, 5, ZONE)).toBe(true);
    expect(withinBusinessDays(FRI, "2026-12-01", 5, ZONE)).toBe(true);
    // Decided Saturday Dec 12: Friday Dec 18 is the 5th business day.
    const sat = new Date("2026-12-12T18:00:00Z");
    expect(withinBusinessDays(sat, "2026-12-18", 5, ZONE)).toBe(true);
    expect(withinBusinessDays(sat, "2026-12-21", 5, ZONE)).toBe(false);
    expect(withinBusinessDays(FRI, "2026-12-14", 1, ZONE)).toBe(true);
    expect(withinBusinessDays(FRI, "2026-12-15", 1, ZONE)).toBe(false);
  });

  it("counts calendar dates across the spring DST change (Chicago, March 14, 2027)", () => {
    // Friday Mar 12, 2027, 4:00 PM CST; the next Friday is in CDT (UTC−5).
    const fri = new Date("2027-03-12T22:00:00Z");
    expect(withinBusinessDays(fri, new Date("2027-03-19T14:00:00Z"), 5, ZONE)).toBe(true);
    expect(withinBusinessDays(fri, new Date("2027-03-20T04:30:00Z"), 5, ZONE)).toBe(true); // 11:30 PM CDT Friday
    expect(withinBusinessDays(fri, new Date("2027-03-22T14:00:00Z"), 5, ZONE)).toBe(false);
    // 11:30 PM CST Friday is Saturday in UTC: still decided Friday.
    expect(withinBusinessDays(new Date("2027-03-13T05:30:00Z"), "2027-03-19", 5, ZONE)).toBe(true);
    expect(withinBusinessDays(new Date("2027-03-13T05:30:00Z"), "2027-03-22", 5, ZONE)).toBe(false);
  });
});

describe("close the loop", () => {
  beforeEach(async () => {
    await resetDatabase();
    await clearEmails();
    email.refuse.clear();
    email.starts.length = 0;
    history.failNext = false;
  });
  afterEach(() => {
    email.refuse.clear();
    vi.restoreAllMocks();
  });

  it("OKR-2, E05-REQ-32, 33: 'Decision messages: 2 of 4 told · 2 within 5 business days'; Withdrew left out", async () => {
    const { hm, roleId } = await setup();
    const ana = await decided(hm, roleId, "Ana Lopez", "declined");
    const ben = await decided(hm, roleId, "Ben Ortiz", "declined");
    const cal = await decided(hm, roleId, "Cal Price", "declined");
    const dee = await decided(hm, roleId, "Dee Hire", "hired");
    await decided(hm, roleId, "Eve Withdrew", "withdrew");
    // Ana: a Sent decision 2 business days later (Tuesday). Ben: a logged decision on Monday.
    await addMessage(ana, "decision", "sent", new Date("2026-12-15T15:00:00Z"));
    await logDecision(ben, hm.userId, "2026-12-14");
    // Not told: an update (not a decision), a Failed decision (E05-REQ-31), a logged contact not marked as the decision.
    await addMessage(cal, "update", "sent", new Date("2026-12-14T15:00:00Z"));
    await addMessage(dee, "decision", "failed", new Date("2026-12-14T15:00:00Z"));
    await logDecision(cal, hm.userId, "2026-12-14", false);

    expect((await getRole(hm, roleId))!.decisionReadout).toBeNull();
    await fill(roleId);
    expect((await getRole(hm, roleId))!.decisionReadout).toEqual({ decided: 4, told: 2, toldWithin: 2, waiting: 2 });

    const screen = await screenOf(hm, roleId);
    expect(screen.recipients.map((r) => [r.personName, r.outcome])).toEqual([
      ["Cal Price", "declined"],
      ["Dee Hire", "hired"],
    ]);
    expect(screen.templates.map((t) => t.name)).toEqual(["Not moving forward", "Position filled", "Welcome aboard"]);
  });

  it("OKR-2: the readout shows on a Closed role too", async () => {
    const { hm, roleId } = await setup();
    const ana = await decided(hm, roleId, "Ana Lopez", "declined");
    await decided(hm, roleId, "Ben Ortiz", "declined");
    await addMessage(ana, "decision", "sent", new Date("2026-12-14T15:00:00Z"));
    await ownerDb().update(role).set({ status: "closed", attachmentCount: 0 }).where(eq(role.id, roleId));
    expect((await getRole(hm, roleId))!.decisionReadout).toEqual({ decided: 2, told: 1, toldWithin: 1, waiting: 1 });
    expect((await screenOf(hm, roleId)).recipients).toHaveLength(1);
  });

  it("AD-29: told after 5 business days counts as told, not within; a logged decision before the outcome counts as within", async () => {
    const { hm, roleId } = await setup();
    const late = await decided(hm, roleId, "Lou Late", "declined");
    const early = await decided(hm, roleId, "Ed Early", "declined");
    // Lou: logged the Monday after next, then a Sent decision even later: the earlier one counts.
    await logDecision(late, hm.userId, "2026-12-21");
    await addMessage(late, "decision", "sent", new Date("2026-12-28T15:00:00Z"));
    await logDecision(early, hm.userId, "2026-12-01");
    await fill(roleId);
    expect((await getRole(hm, roleId))!.decisionReadout).toEqual({ decided: 2, told: 2, toldWithin: 1, waiting: 0 });
  });

  it("E07-REQ-87 (was D5): an Open role's batch opens once anyone needs a decision message, and stays refused before that", async () => {
    const { hm, roleId } = await setup();
    // Nobody decided yet: refused, nothing recorded.
    expect(await listDecisionRecipients(hm, roleId)).toBe("not_ended");
    expect((await auditEvents()).filter((e) => e.action.startsWith("message.batch"))).toHaveLength(0);
    // One declined and not told: the Open role's batch lists them and sends.
    const a = await decided(hm, roleId, "Ana Lopez", "declined");
    const screen = await listDecisionRecipients(hm, roleId);
    expect(screen).not.toBe("not_ended");
    expect(screen).toMatchObject({ recipients: [{ applicationId: a, personName: "Ana Lopez" }] });
    expect(await sendDecisionBatch(hm, roleId, batch([{ applicationId: a }]), fast)).toMatchObject({ ok: true });
    expect(await ownerDb().select().from(message)).toHaveLength(1);
  });

  it("E05-REQ-34..37, INV-8, INV-9: A Sent, B skipped (no email), C Failed with Try again; each filled in for its recipient", async () => {
    const { hm, roleId } = await setup();
    const a = await decided(hm, roleId, "Ana Lopez", "declined");
    const b = await decided(hm, roleId, "Ben Noemail", "declined", { email: null });
    const c = await decided(hm, roleId, "Cal Price", "declined");
    await fill(roleId);
    email.refuse.add("cal@example.org");

    const result = await sendDecisionBatch(hm, roleId, batch([{ applicationId: a }, { applicationId: b }, { applicationId: c }]), fast);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.results.map((r) => [r.applicationId, r.result])).toEqual([
      [a, "sent"],
      [b, "no_email"],
      [c, "failed"],
    ]);

    // Each recipient's own message: own address, own first name; only A's went out.
    const rows = await ownerDb().select().from(message);
    expect(rows).toHaveLength(2);
    const ana = rows.find((m) => m.applicationId === a)!;
    expect(ana).toMatchObject({ kind: "decision", status: "sent", toEmail: "ana@example.org", subject: "Your application for Youth Pastor", templateId: NOT_MOVING_FORWARD.id });
    expect(ana.body).toBe("Hi Ana,\n\nThank you. We chose someone else for Youth Pastor.\n\nJustin Wilke");
    const cal = rows.find((m) => m.applicationId === c)!;
    expect(cal).toMatchObject({ status: "failed", failure: "refused", toEmail: "cal@example.org" });
    expect(cal.body).toContain("Hi Cal,");
    expect((await readEmails()).map((m) => m.to)).toEqual(["ana@example.org"]);

    // C offers Try again on its profile, and it works once the address is accepted.
    expect((await listMessages(hm, c))[0]).toMatchObject({ status: "failed", retryable: true });
    email.refuse.clear();
    expect(await retryMessage(hm, cal.id)).toMatchObject({ ok: true, data: { status: "sent" } });

    // INV-9: each message has its own events; the batch's event holds the role id, outcome and counts only.
    const events = await auditEvents();
    expect(events.filter((e) => e.action === "message.created")).toHaveLength(2);
    expect(events.filter((e) => e.action === "message.delivered").map((e) => e.recordId)).toEqual([ana.id, cal.id]);
    expect(events.filter((e) => e.action === "message.failed").map((e) => e.recordId)).toEqual([cal.id]);
    const [batchEvent] = events.filter((e) => e.action === "message.batch_sent");
    expect(batchEvent).toMatchObject({ outcome: "allowed", actorUserId: hm.userId, recordType: "role", recordId: roleId });
    expect(batchEvent.details).toEqual({ roleId, outcome: "declined", recipients: 3, sent: 1, failed: 1, sending: 0, scheduled: 0, skipped: 1, repeated: 0, batchId: expect.any(String) });
    for (const e of events.filter((x) => x.action.startsWith("message."))) expect(nonIdDetails(e.details as Record<string, unknown>, ENUMS), e.action).toEqual([]);

    // E05-REQ-39: re-opened, A and C (Sent after the retry) are no longer listed; B still needs one.
    expect((await screenOf(hm, roleId)).recipients.map((r) => r.applicationId)).toEqual([b]);
    expect((await getRole(hm, roleId))!.decisionReadout).toMatchObject({ decided: 3, told: 2, waiting: 1 });
  });

  it("one batch per outcome: a Hired candidate in a Declined batch (or the other way) is skipped", async () => {
    const { hm, roleId } = await setup();
    const a = await decided(hm, roleId, "Ana Lopez", "declined");
    const h = await decided(hm, roleId, "Hal Hire", "hired");
    await fill(roleId);
    const declined = await sendDecisionBatch(hm, roleId, batch([{ applicationId: a }, { applicationId: h }]), fast);
    expect(declined.ok && declined.data.results.map((r) => r.result)).toEqual(["sent", "not_decided"]);
    const hired = await sendDecisionBatch(
      hm,
      roleId,
      batch([{ applicationId: h }], { outcome: "hired", templateId: WELCOME_ABOARD.id, subject: "Welcome, {first name}", body: "Welcome aboard, {first name}!" }),
      fast,
    );
    expect(hired.ok && hired.data.results.map((r) => r.result)).toEqual(["sent"]);
    const rows = await ownerDb().select().from(message);
    expect(rows.find((m) => m.applicationId === h)).toMatchObject({ subject: "Welcome, Hal", templateId: WELCOME_ABOARD.id });
  });

  it("E05-REQ-31 link: a Failed decision still needs one and can be in a batch", async () => {
    const { hm, roleId } = await setup();
    const a = await decided(hm, roleId, "Ana Lopez", "declined");
    await addMessage(a, "decision", "failed", new Date());
    await fill(roleId);
    expect((await screenOf(hm, roleId)).recipients.map((r) => [r.applicationId, r.unconfirmed])).toEqual([[a, false]]);
    const result = await sendDecisionBatch(hm, roleId, batch([{ applicationId: a }]), fast);
    expect(result).toMatchObject({ ok: true, data: { results: [{ applicationId: a, result: "sent" }] } });
  });

  it("E05-REQ-44: a decision Sending for 11 minutes is listed as unconfirmed and never sent from the batch", async () => {
    const { hm, roleId } = await setup();
    const a = await decided(hm, roleId, "Ana Lopez", "declined");
    const b = await decided(hm, roleId, "Ben Ortiz", "declined");
    await addMessage(a, "decision", "sending", new Date(Date.now() - 11 * 60_000));
    await fill(roleId);
    const screen = await screenOf(hm, roleId);
    expect(screen.recipients.map((r) => [r.applicationId, r.unconfirmed])).toEqual([
      [a, true],
      [b, false],
    ]);
    // Left unticked (the screen's default): only B is sent.
    expect((await sendDecisionBatch(hm, roleId, batch([{ applicationId: b }]), fast)).ok).toBe(true);
    expect((await readEmails()).map((m) => m.to)).toEqual(["ben@example.org"]);
    // Sent anyway (the screen can't tick it): skipped; the profile is where it is confirmed and sent again (story 6.10).
    const ticked = await sendDecisionBatch(hm, roleId, batch([{ applicationId: a }]), fast);
    expect(ticked.ok && ticked.data.results.map((r) => r.result)).toEqual(["unconfirmed"]);
    expect((await readEmails()).map((m) => m.to)).toEqual(["ben@example.org"]);
  });

  it("E05-REQ-36: the shared edit goes to everyone, fill-ins still per recipient; an unknown {…} is refused before any send", async () => {
    const { hm, roleId } = await setup();
    const a = await decided(hm, roleId, "Ana Lopez", "declined");
    const c = await decided(hm, roleId, "Cal Price", "declined");
    await fill(roleId);

    const refused = await sendDecisionBatch(hm, roleId, batch([{ applicationId: a }, { applicationId: c }], { body: "Hi {nickname}, {first name}." }), fast);
    expect(refused).toMatchObject({ ok: false, error: { code: "invalid_input", message: "Replace {nickname} before sending.", fields: { body: "Replace {nickname} before sending." } } });
    expect(await ownerDb().select().from(message)).toHaveLength(0);
    expect((await auditEvents()).filter((e) => e.action === "message.batch_sent")).toHaveLength(0);

    const result = await sendDecisionBatch(hm, roleId, batch([{ applicationId: a }, { applicationId: c }], { subject: "A note for {full name}", body: "Dear {first name}, thank you." }), fast);
    expect(result.ok).toBe(true);
    const rows = await ownerDb().select().from(message);
    expect(Object.fromEntries(rows.map((m) => [m.applicationId, [m.subject, m.body]]))).toEqual({
      [a]: ["A note for Ana Lopez", "Dear Ana, thank you."],
      [c]: ["A note for Cal Price", "Dear Cal, thank you."],
    });
  });

  it("the cap counts only the recipients sent: 101 waiting with 1 ticked is sent; 101 sent at once is refused", async () => {
    const { hm, roleId } = await setup();
    const ids: string[] = [];
    for (let i = 0; i < 101; i++) ids.push(await decided(hm, roleId, `Person${String(i).padStart(3, "0")} Waiting`, "declined"));
    await fill(roleId);
    expect((await screenOf(hm, roleId)).recipients).toHaveLength(101);
    const one = await sendDecisionBatch(hm, roleId, batch([{ applicationId: ids[0] }]), fast);
    expect(one.ok && one.data.results.map((r) => r.result)).toEqual(["sent"]);
    const all = await sendDecisionBatch(hm, roleId, batch(ids.map((applicationId) => ({ applicationId }))), fast);
    expect(all).toMatchObject({ ok: false, error: { code: "invalid_input", message: BATCH_TOO_BIG } });
    expect(await ownerDb().select().from(message)).toHaveLength(1);
  });

  it("the pace: each send starts at least 500 ms after the previous one started", async () => {
    const { hm, roleId } = await setup();
    const ids = [await decided(hm, roleId, "Ana Lopez", "declined"), await decided(hm, roleId, "Ben Ortiz", "declined"), await decided(hm, roleId, "Cal Price", "declined")];
    await fill(roleId);
    const timeout = vi.spyOn(globalThis, "setTimeout");
    const result = await sendDecisionBatch(hm, roleId, batch(ids.map((applicationId) => ({ applicationId }))));
    expect(result.ok && result.data.results.map((r) => r.result)).toEqual(["sent", "sent", "sent"]);
    const starts = email.starts.map((s) => s.at);
    expect(starts).toHaveLength(3);
    for (let i = 1; i < starts.length; i++) expect(starts[i] - starts[i - 1]).toBeGreaterThanOrEqual(495);
    // Two waits, each at most 500 ms (the time already spent sending is taken off).
    const waits = timeout.mock.calls.map((c) => c[1]).filter((ms): ms is number => typeof ms === "number" && ms > 0 && ms <= 500);
    expect(waits.length).toBeGreaterThanOrEqual(2);
  });

  it("E05-REQ-39, double submit: the same screen sent again is marked repeated and not counted; someone told since the screen loaded is skipped", async () => {
    const { hm, roleId } = await setup();
    const a = await decided(hm, roleId, "Ana Lopez", "declined");
    const b = await decided(hm, roleId, "Ben Ortiz", "declined");
    const c = await decided(hm, roleId, "Cal Price", "declined");
    const d = await decided(hm, roleId, "Dee Sending", "declined");
    await fill(roleId);
    const screen = batch([{ applicationId: a }]);
    expect((await sendDecisionBatch(hm, roleId, screen, fast)).ok).toBe(true);
    // The same screen again (double click, a reload of the action): A's own message, nothing new.
    expect(await sendDecisionBatch(hm, roleId, screen, fast)).toMatchObject({ ok: true, data: { results: [{ applicationId: a, result: "sent", repeated: true }] } });
    expect(await ownerDb().select().from(message)).toHaveLength(1);
    expect(await readEmails()).toHaveLength(1);
    const batchEvents = (await auditEvents()).filter((e) => e.action === "message.batch_sent");
    expect(batchEvents.map((e) => e.details)).toEqual([
      expect.objectContaining({ sent: 1, repeated: 0 }),
      expect.objectContaining({ sent: 0, skipped: 0, repeated: 1 }),
    ]);

    // A message id already used for another application doesn't match.
    const mismatch = await sendDecisionBatch(hm, roleId, batch([{ applicationId: b, messageId: screen.recipients[0].messageId }]), fast);
    expect(mismatch.ok && mismatch.data.results.map((r) => r.result)).toEqual(["id_mismatch"]);

    // Another tab's screen, loaded before: A now has a Sent decision, B a logged decision, D a fresh Sending one.
    await logDecision(b, hm.userId, "2026-12-14");
    await addMessage(d, "decision", "sending", new Date());
    const other = await sendDecisionBatch(hm, roleId, batch([{ applicationId: a }, { applicationId: b }, { applicationId: c }, { applicationId: d }]), fast);
    expect(other.ok && other.data.results.map((r) => r.result)).toEqual(["already_told", "already_told", "sent", "in_progress"]);
    expect((await ownerDb().select().from(message)).filter((m) => m.status === "sent").map((m) => m.applicationId).sort()).toEqual([a, c].sort());
  });

  it("a recorded message whose settle step fails is reported as sending (unconfirmed), not as not sent", async () => {
    const { hm, roleId } = await setup();
    const a = await decided(hm, roleId, "Ana Lopez", "declined");
    await fill(roleId);
    history.failNext = true;
    const result = await sendDecisionBatch(hm, roleId, batch([{ applicationId: a }]), fast);
    expect(result.ok && result.data.results.map((r) => r.result)).toEqual(["sending"]);
    expect((await ownerDb().select().from(message)).map((m) => m.status)).toEqual(["sending"]);
  });

  it("refuses a recipient from another role, an update template, and an unknown role", async () => {
    const { hm, roleId } = await setup();
    const other = await openRole(hm, "Worship Leader");
    const elsewhere = await decided(hm, other.id, "Olive Other", "declined");
    const a = await decided(hm, roleId, "Ana Lopez", "declined");
    await fill(roleId);
    const result = await sendDecisionBatch(hm, roleId, batch([{ applicationId: elsewhere }, { applicationId: a }]), fast);
    expect(result.ok && result.data.results.map((r) => r.result)).toEqual(["not_in_role", "sent"]);

    const update = await sendDecisionBatch(hm, roleId, batch([{ applicationId: a }], { templateId: APPLICATION_UPDATE.id }), fast);
    expect(update).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await sendDecisionBatch(hm, uuidv7(), batch([{ applicationId: a }]), fast)).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await listDecisionRecipients(hm, uuidv7())).toBeNull();
  });

  it("E05-REQ-40: an interviewer can't open the batch or send one; both refusals are recorded", async () => {
    const { hm, chad, roleId } = await setup();
    const a = await decided(hm, roleId, "Ana Lopez", "declined");
    await fill(roleId);
    await expect(listDecisionRecipients(chad, roleId)).rejects.toMatchObject({ code: "forbidden" });
    expect(await sendDecisionBatch(chad, roleId, batch([{ applicationId: a }]), fast)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await ownerDb().select().from(message)).toHaveLength(0);
    const refusals = (await auditEvents()).filter((e) => e.outcome === "refused").map((e) => [e.action, e.actorUserId, e.recordId, e.details]);
    expect(refusals).toEqual([
      ["message.batch_opened", chad.userId, roleId, { permission: "message.send" }],
      ["message.batch_sent", chad.userId, roleId, { permission: "message.send" }],
    ]);
    // The interviewer still sees the readout on the role page.
    expect((await getRole(chad, roleId))!.decisionReadout).toEqual({ decided: 1, told: 0, toldWithin: 0, waiting: 1 });
  });

  it("opening the batch screen records message.batch_opened with the count", async () => {
    const { hm, roleId } = await setup();
    await decided(hm, roleId, "Ana Lopez", "declined");
    await fill(roleId);
    await listDecisionRecipients(hm, roleId);
    const [event] = (await auditEvents()).filter((e) => e.action === "message.batch_opened");
    expect(event).toMatchObject({ outcome: "allowed", recordType: "role", recordId: roleId, details: { count: 1 } });
  });
});
