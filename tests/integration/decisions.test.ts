import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Story 5.4 (E05-REQ-32..40, OKR-2, AD-29, INV-9): the decision readout, the
 * Send decision messages batch and its per-recipient results. Email goes to
 * the capture transport; refusals come from a mocked `sendEmail` for chosen
 * addresses. Tests never reach Resend.
 */

const email = vi.hoisted(() => ({ refuse: new Set<string>() }));

vi.mock("@/src/platform/email", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/src/platform/email")>();
  return {
    ...real,
    sendEmail: vi.fn(async (message: Parameters<typeof real.sendEmail>[0]) => {
      if (email.refuse.has(message.to)) throw new real.EmailRefusedError("validation_error");
      return real.sendEmail(message);
    }),
  };
});

const { listDecisionRecipients, listMessages, retryMessage, sendDecisionBatch, BATCH_TOO_BIG } = await import("@/src/access/messages");
const { getRole } = await import("@/src/access/roles");
const { withinBusinessDays } = await import("@/src/comms/business-days");
const { loggedContact, message } = await import("@/src/comms/schema");
const { STARTER_TEMPLATES } = await import("@/src/comms/starter-templates");
const { application, role } = await import("@/src/hiring/schema");
const { actorFor, addCandidateOk, addUser, auditEvents, clearEmails, nonIdDetails, openRole, ownerDb, readEmails, resetDatabase } = await import("./helpers");

const NOT_MOVING_FORWARD = STARTER_TEMPLATES.find((t) => t.name === "Not moving forward")!;
const APPLICATION_UPDATE = STARTER_TEMPLATES.find((t) => t.name === "Application update")!;
const ZONE = "America/Chicago";
/** Friday Dec 11, 2026, 4:00 PM in Chicago (CST, UTC−6). */
const FRI = new Date("2026-12-11T22:00:00Z");
const ENUMS = new Set(["decision", "sending", "sent", "failed", "refused", "message.send"]);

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

const batch = (recipients: { applicationId: string; selected?: boolean; messageId?: string }[], text: { subject?: string; body?: string } = {}) => ({
  templateId: NOT_MOVING_FORWARD.id,
  subject: text.subject ?? "Your application for {role title}",
  body: text.body ?? "Hi {first name},\n\nThank you. We chose someone else for {role title}.\n\n{sender name}",
  recipients: recipients.map((r) => ({ applicationId: r.applicationId, messageId: r.messageId ?? uuidv7(), selected: r.selected ?? true })),
});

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
});

describe("close the loop", () => {
  beforeEach(async () => {
    await resetDatabase();
    await clearEmails();
    email.refuse.clear();
  });
  afterEach(() => {
    email.refuse.clear();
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
    expect((await getRole(hm, roleId))!.decisionReadout).toEqual({ decided: 4, told: 2, toldWithin: 2 });

    const screen = await listDecisionRecipients(hm, roleId);
    expect(screen!.recipients.map((r) => r.personName)).toEqual(["Cal Price", "Dee Hire"]);
    expect(screen!.templates.map((t) => t.name)).toEqual(["Not moving forward", "Position filled", "Welcome aboard"]);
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
    expect((await getRole(hm, roleId))!.decisionReadout).toEqual({ decided: 2, told: 2, toldWithin: 1 });
  });

  it("E05-REQ-34..37, INV-8, INV-9: A Sent, B skipped (no email), C Failed with Try again; each filled in for its recipient", async () => {
    const { hm, roleId } = await setup();
    const a = await decided(hm, roleId, "Ana Lopez", "declined");
    const b = await decided(hm, roleId, "Ben Noemail", "declined", { email: null });
    const c = await decided(hm, roleId, "Cal Price", "hired");
    await fill(roleId);
    email.refuse.add("cal@example.org");

    const result = await sendDecisionBatch(hm, roleId, batch([{ applicationId: a }, { applicationId: b }, { applicationId: c }]), { pauseMs: 0 });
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
    const sent = await readEmails();
    expect(sent.map((m) => m.to)).toEqual(["ana@example.org"]);

    // C offers Try again on its profile, and it works once the address is accepted.
    expect((await listMessages(hm, c))[0]).toMatchObject({ status: "failed", retryable: true });
    email.refuse.clear();
    expect(await retryMessage(hm, cal.id)).toMatchObject({ ok: true, data: { status: "sent" } });

    // INV-9: each message has its own events; the batch's event holds the role id and counts only.
    const events = await auditEvents();
    expect(events.filter((e) => e.action === "message.created")).toHaveLength(2);
    expect(events.filter((e) => e.action === "message.delivered").map((e) => e.recordId)).toEqual([ana.id, cal.id]);
    expect(events.filter((e) => e.action === "message.failed").map((e) => e.recordId)).toEqual([cal.id]);
    const [batchEvent] = events.filter((e) => e.action === "message.batch_sent");
    expect(batchEvent).toMatchObject({ outcome: "allowed", actorUserId: hm.userId, recordType: "role", recordId: roleId });
    expect(batchEvent.details).toEqual({ roleId, listed: 3, selected: 3, sent: 1, failed: 1, sending: 0, skipped: 1, notSelected: 0 });
    for (const e of events.filter((x) => x.action.startsWith("message."))) expect(nonIdDetails(e.details as Record<string, unknown>, ENUMS), e.action).toEqual([]);

    // E05-REQ-39: re-opened, A is no longer listed; C (Sent after the retry) neither; B still needs one.
    const again = await listDecisionRecipients(hm, roleId);
    expect(again!.recipients.map((r) => r.applicationId)).toEqual([b]);
    expect((await getRole(hm, roleId))!.decisionReadout).toEqual({ decided: 3, told: 2, toldWithin: expect.any(Number) });
  });

  it("E05-REQ-31 link: a Failed decision still needs one and can be in a batch", async () => {
    const { hm, roleId } = await setup();
    const a = await decided(hm, roleId, "Ana Lopez", "declined");
    await addMessage(a, "decision", "failed", new Date());
    await fill(roleId);
    expect((await listDecisionRecipients(hm, roleId))!.recipients.map((r) => r.applicationId)).toEqual([a]);
    const result = await sendDecisionBatch(hm, roleId, batch([{ applicationId: a }]), { pauseMs: 0 });
    expect(result).toMatchObject({ ok: true, data: { results: [{ applicationId: a, result: "sent" }] } });
  });

  it("E05-REQ-36: the shared edit goes to everyone, fill-ins still per recipient; an unknown {…} is refused before any send", async () => {
    const { hm, roleId } = await setup();
    const a = await decided(hm, roleId, "Ana Lopez", "declined");
    const c = await decided(hm, roleId, "Cal Price", "declined");
    await fill(roleId);

    const refused = await sendDecisionBatch(hm, roleId, batch([{ applicationId: a }, { applicationId: c }], { body: "Hi {nickname}, {first name}." }), { pauseMs: 0 });
    expect(refused).toMatchObject({ ok: false, error: { code: "invalid_input", message: "Replace {nickname} before sending.", fields: { body: "Replace {nickname} before sending." } } });
    expect(await ownerDb().select().from(message)).toHaveLength(0);
    expect((await auditEvents()).filter((e) => e.action === "message.batch_sent")).toHaveLength(0);

    const result = await sendDecisionBatch(hm, roleId, batch([{ applicationId: a }, { applicationId: c }], { subject: "A note for {full name}", body: "Dear {first name}, thank you." }), {
      pauseMs: 0,
    });
    expect(result.ok).toBe(true);
    const rows = await ownerDb().select().from(message);
    expect(Object.fromEntries(rows.map((m) => [m.applicationId, [m.subject, m.body]]))).toEqual({
      [a]: ["A note for Ana Lopez", "Dear Ana, thank you."],
      [c]: ["A note for Cal Price", "Dear Cal, thank you."],
    });
  });

  it("E05-REQ-35: an unticked recipient is not sent and listed as not selected", async () => {
    const { hm, roleId } = await setup();
    const a = await decided(hm, roleId, "Ana Lopez", "declined");
    const b = await decided(hm, roleId, "Ben Ortiz", "declined");
    await fill(roleId);
    const result = await sendDecisionBatch(hm, roleId, batch([{ applicationId: a }, { applicationId: b, selected: false }]), { pauseMs: 0 });
    expect(result).toMatchObject({ ok: true, data: { results: [{ result: "sent" }, { applicationId: b, result: "not_selected" }] } });
    expect((await ownerDb().select().from(message)).map((m) => m.applicationId)).toEqual([a]);
    const [event] = (await auditEvents()).filter((e) => e.action === "message.batch_sent");
    expect(event.details).toMatchObject({ selected: 1, sent: 1, notSelected: 1, skipped: 0 });
  });

  it("E05-REQ-39, double submit: the same screen sent again sends no one twice; someone told since the screen loaded is skipped", async () => {
    const { hm, roleId } = await setup();
    const a = await decided(hm, roleId, "Ana Lopez", "declined");
    const b = await decided(hm, roleId, "Ben Ortiz", "declined");
    const c = await decided(hm, roleId, "Cal Price", "declined");
    const d = await decided(hm, roleId, "Dee Sending", "declined");
    await fill(roleId);
    const screen = batch([{ applicationId: a }]);
    expect((await sendDecisionBatch(hm, roleId, screen, { pauseMs: 0 })).ok).toBe(true);
    // The same screen again (double click, a reload of the action): A's own message, nothing new.
    expect(await sendDecisionBatch(hm, roleId, screen, { pauseMs: 0 })).toMatchObject({ ok: true, data: { results: [{ applicationId: a, result: "sent" }] } });
    expect(await ownerDb().select().from(message)).toHaveLength(1);
    expect(await readEmails()).toHaveLength(1);

    // Another tab's screen, loaded before: A now has a Sent decision, B a logged decision, D a fresh Sending one.
    await logDecision(b, hm.userId, "2026-12-14");
    await addMessage(d, "decision", "sending", new Date());
    const other = await sendDecisionBatch(hm, roleId, batch([{ applicationId: a }, { applicationId: b }, { applicationId: c }, { applicationId: d }]), { pauseMs: 0 });
    expect(other.ok && other.data.results.map((r) => r.result)).toEqual(["already_told", "already_told", "sent", "in_progress"]);
    expect((await ownerDb().select().from(message)).filter((m) => m.status === "sent").map((m) => m.applicationId).sort()).toEqual([a, c].sort());
  });

  it("refuses a recipient from another role, an update template, and more than 100 recipients", async () => {
    const { hm, roleId } = await setup();
    const other = await openRole(hm, "Worship Leader");
    const elsewhere = await decided(hm, other.id, "Olive Other", "declined");
    const a = await decided(hm, roleId, "Ana Lopez", "declined");
    await fill(roleId);
    const result = await sendDecisionBatch(hm, roleId, batch([{ applicationId: elsewhere }, { applicationId: a }]), { pauseMs: 0 });
    expect(result.ok && result.data.results.map((r) => r.result)).toEqual(["not_in_role", "sent"]);

    const update = await sendDecisionBatch(hm, roleId, { ...batch([{ applicationId: a }]), templateId: APPLICATION_UPDATE.id }, { pauseMs: 0 });
    expect(update).toMatchObject({ ok: false, error: { code: "not_found" } });

    const many = Array.from({ length: 101 }, () => ({ applicationId: uuidv7() }));
    expect(await sendDecisionBatch(hm, roleId, batch(many), { pauseMs: 0 })).toMatchObject({ ok: false, error: { code: "invalid_input", message: BATCH_TOO_BIG } });
    expect(await sendDecisionBatch(hm, uuidv7(), batch([{ applicationId: a }]), { pauseMs: 0 })).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await listDecisionRecipients(hm, uuidv7())).toBeNull();
  });

  it("E05-REQ-40: an interviewer can't open the batch or send one; both refusals are recorded", async () => {
    const { hm, chad, roleId } = await setup();
    const a = await decided(hm, roleId, "Ana Lopez", "declined");
    await fill(roleId);
    await expect(listDecisionRecipients(chad, roleId)).rejects.toMatchObject({ code: "forbidden" });
    expect(await sendDecisionBatch(chad, roleId, batch([{ applicationId: a }]), { pauseMs: 0 })).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await ownerDb().select().from(message)).toHaveLength(0);
    const refusals = (await auditEvents()).filter((e) => e.outcome === "refused").map((e) => [e.action, e.actorUserId, e.recordId, e.details]);
    expect(refusals).toEqual([
      ["message.batch_opened", chad.userId, roleId, { permission: "message.send" }],
      ["message.batch_sent", chad.userId, roleId, { permission: "message.send" }],
    ]);
    // The interviewer still sees the readout on the role page.
    expect((await getRole(chad, roleId))!.decisionReadout).toEqual({ decided: 1, told: 0, toldWithin: 0 });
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
