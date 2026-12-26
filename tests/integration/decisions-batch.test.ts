// Sending a batch of decision messages.

import { v7 as uuidv7 } from "uuid";
import { describe, expect, it, vi } from "vitest";
import {
  listDecisionRecipients,
  listMessages,
  retryMessage,
  sendDecisionBatch,
  BATCH_TOO_BIG,
  getRole,
  message,
  auditEvents,
  nonIdDetails,
  openRole,
  ownerDb,
  readEmails,
  NOT_MOVING_FORWARD,
  APPLICATION_UPDATE,
  WELCOME_ABOARD,
  ENUMS,
  setup,
  decided,
  addMessage,
  logDecision,
  fill,
  batch,
  fast,
  screenOf,
  suiteHooks,
} from "./decisions-setup";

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

describe("close the loop", () => {
  suiteHooks({ email, history });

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
});
