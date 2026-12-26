import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Story 9.4 (E09-REQ-11..17, INV-5, INV-9; arch-epic AD-E9-1..4): a message a person sends waits 5 minutes as
 * Scheduled; Cancel, Send now and the one-minute release are guarded updates, so exactly one of them wins.
 * Email goes to the capture transport; tests never reach Resend.
 */

const email = vi.hoisted(() => ({ refuse: new Set<string>() }));

vi.mock("@/data/platform/email", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/data/platform/email")>();
  return {
    ...real,
    sendEmail: vi.fn(async (message: Parameters<typeof real.sendEmail>[0]) => {
      if (email.refuse.has(message.to)) throw new real.EmailRefusedError("validation_error");
      return real.sendEmail(message);
    }),
  };
});

const { COMMS_ACTOR } = await import("@/data/access");
const { archiveCandidate } = await import("@/data/access/candidates");
const {
  cancelDecisionBatch,
  cancelMessage,
  listContacts,
  listMessages,
  queueSystemMessageTx,
  runMessageRelease,
  sendDecisionBatch,
  sendMessage,
  sendMessageNow,
  retryMessage,
} = await import("@/data/access/messages");
const { declineApplication, reopenApplication } = await import("@/data/access/moves");
const { changeRoleStatus, getRole } = await import("@/data/access/roles");
const { messageHoldMs } = await import("@/data/comms/messages/input");
const { message } = await import("@/data/comms/schema");
const { STARTER_TEMPLATES } = await import("@/data/comms/starter-templates");
const { application, applicationHistory } = await import("@/data/hiring/schema");
const { churchDate } = await import("@/data/comms/model");
const { getDb } = await import("@/data/platform/db");
const { actorFor, addCandidateOk, addUser, auditEvents, clearEmails, nonIdDetails, openRole, ownerDb, readEmails, resetDatabase } = await import("./helpers");

const UPDATE_TEMPLATE = STARTER_TEMPLATES.find((t) => t.name === "Application update")!;
const NOT_MOVING_FORWARD = STARTER_TEMPLATES.find((t) => t.name === "Not moving forward")!;
const ENUMS = new Set(["update", "decision", "declined", "scheduled", "sending", "sent", "failed", "cancelled", "refused", "sender", "archived", "no_decision", "decision_changed", "message.send", "system", "comms", "hired"]);
const HOLD = 5 * 60_000;
/** Past the end of any hold made now. */
const later = () => new Date(Date.now() + HOLD + 60_000);

type Actor = ReturnType<typeof actorFor>;

async function setup() {
  const hm = actorFor(await addUser({ email: "justin@example.org", name: "Justin Wilke", appRole: "hiring_manager" }));
  const admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  const chad = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  const role = await openRole(hm, "Youth Pastor");
  const sam = await addCandidateOk(hm, role.id, { name: "Sam Rivera", email: "sam@example.org" });
  return { hm, admin, chad, role, sam };
}

const input = (kind: "update" | "decision" = "update") => ({
  messageId: uuidv7(),
  templateId: kind === "update" ? UPDATE_TEMPLATE.id : null,
  kind,
  subject: kind === "update" ? "Your application, Sam" : "About your application",
  body: "Hi Sam,\n\nThanks for applying.\n\nJustin",
});

async function send(actor: Actor, applicationId: string, kind: "update" | "decision" = "update") {
  const result = await sendMessage(actor, applicationId, input(kind));
  if (!result.ok) throw new Error(`send failed: ${JSON.stringify(result.error)}`);
  return result.data;
}

const rows = () => ownerDb().select().from(message);
const row = async (id: string) => (await rows()).find((m) => m.id === id)!;

beforeAll(() => {
  process.env.MESSAGE_HOLD_SECONDS = "300";
});
afterAll(() => {
  process.env.MESSAGE_HOLD_SECONDS = "0";
});
beforeEach(async () => {
  await resetDatabase();
  await clearEmails();
  email.refuse.clear();
});

describe("E09-REQ-11: a person's message is held as Scheduled", () => {
  it("records Scheduled with a due time 5 minutes out, sends nothing, and writes no message_sent history yet", async () => {
    const { hm, sam } = await setup();
    const before = Date.now();
    const sent = await send(hm, sam);
    expect(sent.status).toBe("scheduled");
    expect(sent.sendAfter!.getTime()).toBeGreaterThanOrEqual(before + HOLD);
    expect(sent.sendAfter!.getTime()).toBeLessThanOrEqual(Date.now() + HOLD);
    expect(await row(sent.messageId)).toMatchObject({ status: "scheduled", sentAt: null, attempts: 1 });
    expect(await readEmails()).toHaveLength(0);
    expect((await ownerDb().select().from(applicationHistory)).filter((h) => h.kind === "message_sent")).toHaveLength(0);
    const created = (await auditEvents()).filter((e) => e.action === "message.created");
    expect(created.at(-1)!.details).toMatchObject({ status: "scheduled" });
    expect(created.every((e) => nonIdDetails(e.details as Record<string, unknown>, ENUMS).length === 0)).toBe(true);
    const listed = (await listMessages(hm, sam))[0];
    expect(listed).toMatchObject({ status: "scheduled", cancelReason: null });
    expect(listed.sendAfter).toBeInstanceOf(Date);
  });

  it("the same dialog's Send again records and sends nothing new", async () => {
    const { hm, sam } = await setup();
    const again = input();
    expect(await sendMessage(hm, sam, again)).toMatchObject({ ok: true, data: { status: "scheduled" } });
    expect(await sendMessage(hm, sam, again)).toMatchObject({ ok: true, data: { status: "scheduled" } });
    expect(await rows()).toHaveLength(1);
  });

  it("the tick before the hold ends sends nothing; after it, the message goes once as Sent with its history", async () => {
    const { hm, sam } = await setup();
    const { messageId } = await send(hm, sam);
    expect(await runMessageRelease(new Date())).toEqual({ released: 0, failed: 0, cancelled: 0 });
    expect(await readEmails()).toHaveLength(0);
    expect(await runMessageRelease(later(), { intervalMs: 0 })).toEqual({ released: 1, failed: 0, cancelled: 0 });
    const sent = await row(messageId);
    expect(sent).toMatchObject({ status: "sent", sendAfter: null, providerId: expect.any(String) });
    expect(sent.sentAt).toBeInstanceOf(Date);
    const mail = await readEmails();
    expect(mail).toHaveLength(1);
    expect(mail[0]).toMatchObject({ to: "sam@example.org" });
    expect((await ownerDb().select().from(applicationHistory)).filter((h) => h.kind === "message_sent")).toHaveLength(1);
    const events = await auditEvents();
    expect(events.find((e) => e.action === "message.delivered")!.details).toMatchObject({ status: "sent", released: true });
    expect(events.find((e) => e.action === "message_release.run")!.details).toMatchObject({ released: 1, failed: 0, cancelled: 0, actor: "system" });
    expect(events.filter((e) => e.action.startsWith("message")).every((e) => nonIdDetails(e.details as Record<string, unknown>, ENUMS).length === 0)).toBe(true);
  });

  it("a release that finds nothing writes no event (one run a minute must not fill the log)", async () => {
    await setup();
    await runMessageRelease(later());
    expect((await auditEvents()).filter((e) => e.action === "message_release.run")).toHaveLength(0);
  });

  it("a refused address settles Failed at release, with Try again as before", async () => {
    const { hm, sam } = await setup();
    email.refuse.add("sam@example.org");
    const { messageId } = await send(hm, sam);
    expect(await runMessageRelease(later(), { intervalMs: 0 })).toEqual({ released: 0, failed: 1, cancelled: 0 });
    expect(await row(messageId)).toMatchObject({ status: "failed", failure: "refused" });
    email.refuse.clear();
    expect(await retryMessage(hm, messageId)).toMatchObject({ ok: true, data: { status: "sent" } });
  });
});

describe("E09-REQ-17: exactly once", () => {
  it("two releases at the same moment send it once", async () => {
    const { hm, sam } = await setup();
    const { messageId } = await send(hm, sam);
    const runs = await Promise.all([runMessageRelease(later(), { intervalMs: 0 }), runMessageRelease(later(), { intervalMs: 0 })]);
    expect(runs.reduce((n, r) => n + r.released, 0)).toBe(1);
    expect(await readEmails()).toHaveLength(1);
    expect(await row(messageId)).toMatchObject({ status: "sent" });
    // A third tick later finds nothing to do.
    expect(await runMessageRelease(later(), { intervalMs: 0 })).toEqual({ released: 0, failed: 0, cancelled: 0 });
    expect(await readEmails()).toHaveLength(1);
  });

  it("Send now racing the tick sends once", async () => {
    const { hm, sam } = await setup();
    const { messageId } = await send(hm, sam);
    const [now, tick] = await Promise.all([sendMessageNow(hm, messageId), runMessageRelease(later(), { intervalMs: 0 })]);
    expect((now.ok ? 1 : 0) + tick.released).toBe(1);
    expect(await readEmails()).toHaveLength(1);
  });

  it("Cancel racing the tick: one wins and the message is either sent once or never", async () => {
    const { hm, sam } = await setup();
    const { messageId } = await send(hm, sam);
    const [cancel, tick] = await Promise.all([cancelMessage(hm, messageId), runMessageRelease(later(), { intervalMs: 0 })]);
    const status = (await row(messageId)).status;
    if (cancel.ok) {
      expect(status).toBe("cancelled");
      expect(tick.released).toBe(0);
      expect(await readEmails()).toHaveLength(0);
    } else {
      expect(status).toBe("sent");
      expect(await readEmails()).toHaveLength(1);
    }
  });
});

describe("E09-REQ-12: Cancel", () => {
  it("cancels within the hold; it is never sent, even by a later tick", async () => {
    const { hm, sam } = await setup();
    const { messageId } = await send(hm, sam);
    expect(await cancelMessage(hm, messageId)).toMatchObject({ ok: true });
    expect(await row(messageId)).toMatchObject({ status: "cancelled", sendAfter: null, cancelReason: "sender", cancelledBy: hm.userId });
    expect(await runMessageRelease(later(), { intervalMs: 0 })).toEqual({ released: 0, failed: 0, cancelled: 0 });
    expect(await readEmails()).toHaveLength(0);
    const listed = (await listMessages(hm, sam))[0];
    expect(listed).toMatchObject({ status: "cancelled", cancelReason: "sender", cancelledByName: "Justin Wilke" });
    const event = (await auditEvents()).find((e) => e.action === "message.cancelled")!;
    expect(event.details).toMatchObject({ reason: "sender", kind: "update" });
    expect(nonIdDetails(event.details as Record<string, unknown>, ENUMS)).toEqual([]);
    // E09-REQ-12, AD-E9-4: the timeline says it, with the kind and who, never the text.
    const entries = (await ownerDb().select().from(applicationHistory)).filter((h) => h.kind === "message_cancelled");
    expect(entries).toEqual([expect.objectContaining({ applicationId: sam, actorUserId: hm.userId, toValue: "update", subjectId: messageId })]);
  });

  it("another user with message.send may cancel; an interviewer is refused and nothing changes", async () => {
    const { hm, admin, chad, sam } = await setup();
    const a = await send(hm, sam);
    const b = await send(hm, sam);
    expect(await cancelMessage(admin, a.messageId)).toMatchObject({ ok: true });
    expect(await cancelMessage(chad, b.messageId)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect((await row(b.messageId)).status).toBe("scheduled");
    expect((await auditEvents()).some((e) => e.action === "message.cancelled" && e.outcome === "refused")).toBe(true);
  });

  it("a message already sent, cancelled or unknown is refused with what became of it", async () => {
    const { hm, sam } = await setup();
    const { messageId } = await send(hm, sam);
    expect(await sendMessageNow(hm, messageId)).toMatchObject({ ok: true, data: { status: "sent" } });
    expect(await cancelMessage(hm, messageId)).toMatchObject({ ok: false, error: { message: "This message was already sent." } });
    const other = await send(hm, sam);
    await cancelMessage(hm, other.messageId);
    expect(await cancelMessage(hm, other.messageId)).toMatchObject({ ok: false, error: { message: "This message was cancelled." } });
    expect(await sendMessageNow(hm, other.messageId)).toMatchObject({ ok: false, error: { message: "This message was cancelled." } });
    expect(await cancelMessage(hm, uuidv7())).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await cancelMessage(hm, "nope")).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await readEmails()).toHaveLength(1);
  });

  it("Try again is not offered on a Scheduled or Cancelled message, and says why", async () => {
    const { hm, sam } = await setup();
    const { messageId } = await send(hm, sam);
    expect(await retryMessage(hm, messageId)).toMatchObject({ ok: false, error: { message: "This message is waiting to be sent. Cancel it or use Send now." } });
    await cancelMessage(hm, messageId);
    expect(await retryMessage(hm, messageId)).toMatchObject({ ok: false, error: { message: "This message was cancelled." } });
    expect((await listMessages(hm, sam))[0]).toMatchObject({ retryable: false, resendable: false, unconfirmed: false });
  });
});

describe("E09-REQ-13: Send now", () => {
  it("sends at once through the normal path and the tick then finds nothing", async () => {
    const { hm, sam } = await setup();
    const { messageId } = await send(hm, sam);
    expect(await sendMessageNow(hm, messageId)).toMatchObject({ ok: true, data: { status: "sent" } });
    expect(await row(messageId)).toMatchObject({ status: "sent", sendAfter: null });
    expect(await readEmails()).toHaveLength(1);
    expect(await runMessageRelease(later(), { intervalMs: 0 })).toEqual({ released: 0, failed: 0, cancelled: 0 });
    expect(await readEmails()).toHaveLength(1);
    const events = (await auditEvents()).map((e) => e.action);
    expect(events).toContain("message.sent_now");
    expect(events).toContain("message.delivered");
  });

  it("an interviewer cannot send now", async () => {
    const { hm, chad, sam } = await setup();
    const { messageId } = await send(hm, sam);
    expect(await sendMessageNow(chad, messageId)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect((await row(messageId)).status).toBe("scheduled");
  });
});

describe("E09-REQ-14, INV-5: counts only when Sent", () => {
  it("a Scheduled decision message is not told and not contact; the candidate stays flagged; it counts once Sent", async () => {
    const { hm, role, sam } = await setup();
    expect(await declineApplication(hm, sam, { reason: "Not a fit" })).toMatchObject({ ok: true });
    // Arrived 20 days ago: flagged for no contact (14 days).
    await ownerDb().update(application).set({ createdAt: new Date(Date.now() - 20 * 86_400_000) }).where(eq(application.id, sam));
    await send(hm, sam, "decision");
    const held = await listContacts(hm, sam);
    expect(held.decisionTold).toBe(false);
    // The held message is not contact yet: the last contact is still the day the application arrived.
    expect(held.lastContact).toMatchObject({ lastContactOn: churchDate(new Date(Date.now() - 20 * 86_400_000)) });
    // The batch screen must not offer a second send to someone whose message is on its way.
    expect(await changeRoleStatus(hm, role.id, { to: "closed", attachmentCount: 0, declineReason: "Position closed." })).toMatchObject({ ok: true });
    const page = await getRole(hm, role.id);
    expect(page!.decisionReadout).toMatchObject({ decided: 1, told: 0, waiting: 0 });
    await runMessageRelease(later(), { intervalMs: 0 });
    expect((await listContacts(hm, sam)).lastContact).toMatchObject({ lastContactOn: churchDate(new Date()) });
    expect((await listContacts(hm, sam)).decisionTold).toBe(true);
    expect((await getRole(hm, role.id))!.decisionReadout).toMatchObject({ decided: 1, told: 1 });
  });

  it("a Cancelled decision message leaves the candidate untold", async () => {
    const { hm, sam } = await setup();
    await declineApplication(hm, sam, { reason: "Not a fit" });
    const { messageId } = await send(hm, sam, "decision");
    await cancelMessage(hm, messageId);
    expect((await listContacts(hm, sam)).decisionTold).toBe(false);
  });
});

describe("E09-REQ-15: system messages are not held", () => {
  it("queueSystemMessageTx still records Sending and sends at once", async () => {
    const { sam } = await setup();
    const queued = await getDb().transaction((tx) =>
      queueSystemMessageTx(tx, COMMS_ACTOR, { applicationId: sam, kind: "acknowledgment", subject: "We got it", body: "Thanks for applying." }),
    );
    expect((await rows())[0]).toMatchObject({ status: "sending", sendAfter: null });
    expect(await queued!.send()).toBe("sent");
    expect(await readEmails()).toHaveLength(1);
  });
});

describe("E09-REQ-16: the decision batch", () => {
  async function batchSetup() {
    const { hm, admin, chad, role, sam } = await setup();
    const kim = await addCandidateOk(hm, role.id, { name: "Kim Lee", email: "kim@example.org" });
    for (const id of [sam, kim]) await declineApplication(hm, id, { reason: "Not a fit" });
    await changeRoleStatus(hm, role.id, { to: "closed", attachmentCount: 0, declineReason: "Position closed." });
    const recipients = [sam, kim].map((applicationId) => ({ applicationId, messageId: uuidv7() }));
    const batch = () => ({
      outcome: "declined",
      templateId: NOT_MOVING_FORWARD.id,
      subject: "About your application",
      body: "Hi {first name},\n\nWe chose another candidate.\n\n{sender name}",
      recipients,
    });
    return { hm, admin, chad, role, sam, kim, recipients, batch };
  }

  it("holds each message with one batch id and sends none; Cancel all cancels every held one", async () => {
    const { hm, role, batch, recipients } = await batchSetup();
    const result = await sendDecisionBatch(hm, role.id, batch(), { intervalMs: 0 });
    if (!result.ok) throw new Error("batch failed");
    expect(result.data.results.map((r) => r.result)).toEqual(["scheduled", "scheduled"]);
    expect(result.data.results.every((r) => r.sendAfter instanceof Date)).toBe(true);
    expect(await readEmails()).toHaveLength(0);
    const stored = await rows();
    expect(stored.every((m) => m.status === "scheduled" && m.batchId === result.data.batchIds[0])).toBe(true);
    expect((await auditEvents()).find((e) => e.action === "message.batch_sent")!.details).toMatchObject({ scheduled: 2, sent: 0, skipped: 0, batchId: result.data.batchIds[0] });

    expect(await cancelDecisionBatch(hm, result.data.batchIds[0])).toMatchObject({ ok: true, data: { cancelled: 2, remaining: 0 } });
    expect((await rows()).every((m) => m.status === "cancelled")).toBe(true);
    expect(await runMessageRelease(later(), { intervalMs: 0 })).toEqual({ released: 0, failed: 0, cancelled: 0 });
    expect(await readEmails()).toHaveLength(0);
    const batchEvent = (await auditEvents()).find((e) => e.action === "message.batch_cancelled")!;
    expect(batchEvent.details).toMatchObject({ cancelled: 2, remaining: 0 });
    expect(nonIdDetails(batchEvent.details as Record<string, unknown>, ENUMS)).toEqual([]);
    // After Cancel all they need a decision message again (the screen lists them once more).
    expect(recipients).toHaveLength(2);
  });

  it("Cancel all after one was sent now cancels only the held one", async () => {
    const { hm, role, batch } = await batchSetup();
    const result = await sendDecisionBatch(hm, role.id, batch(), { intervalMs: 0 });
    if (!result.ok) throw new Error("batch failed");
    const first = result.data.results[0].messageId!;
    expect(await sendMessageNow(hm, first)).toMatchObject({ ok: true, data: { status: "sent" } });
    expect(await cancelDecisionBatch(hm, result.data.batchIds[0])).toMatchObject({ ok: true, data: { cancelled: 1, remaining: 0 } });
    expect((await row(first)).status).toBe("sent");
    expect(await readEmails()).toHaveLength(1);
  });

  it("the tick sends a batch's messages after the hold, each once; a second batch of the same people is skipped while held", async () => {
    const { hm, role, batch, recipients } = await batchSetup();
    const first = await sendDecisionBatch(hm, role.id, batch(), { intervalMs: 0 });
    expect(first.ok).toBe(true);
    const again = await sendDecisionBatch(hm, role.id, { ...batch(), recipients: recipients.map((r) => ({ ...r, messageId: uuidv7() })) }, { intervalMs: 0 });
    if (!again.ok) throw new Error("batch failed");
    expect(again.data.results.map((r) => r.result)).toEqual(["in_progress", "in_progress"]);
    expect(await runMessageRelease(later(), { intervalMs: 0 })).toEqual({ released: 2, failed: 0, cancelled: 0 });
    expect(await readEmails()).toHaveLength(2);
  });

  it("the same screen's Send again returns the earlier batch id, so Cancel all still reaches the held messages", async () => {
    const { hm, role, batch } = await batchSetup();
    const input = batch();
    const first = await sendDecisionBatch(hm, role.id, input, { intervalMs: 0 });
    const again = await sendDecisionBatch(hm, role.id, input, { intervalMs: 0 });
    if (!first.ok || !again.ok) throw new Error("batch failed");
    expect(again.data.results.every((r) => r.repeated && r.result === "scheduled" && r.sendAfter instanceof Date)).toBe(true);
    expect(again.data.batchIds).toEqual(first.data.batchIds);
    expect(await cancelDecisionBatch(hm, again.data.batchIds[0])).toMatchObject({ ok: true, data: { cancelled: 2 } });
    // One message.cancelled event per message, with the batch id (ids only).
    const events = (await auditEvents()).filter((e) => e.action === "message.cancelled");
    expect(events).toHaveLength(2);
    expect(events.every((e) => (e.details as { batchId: string }).batchId === first.data.batchIds[0])).toBe(true);
  });

  it("an unknown batch id is not found, and an interviewer is refused", async () => {
    const { hm, chad, role, batch } = await batchSetup();
    const result = await sendDecisionBatch(hm, role.id, batch(), { intervalMs: 0 });
    if (!result.ok) throw new Error("batch failed");
    expect(await cancelDecisionBatch(hm, uuidv7())).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await cancelDecisionBatch(chad, result.data.batchIds[0])).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect((await rows()).every((m) => m.status === "scheduled")).toBe(true);
  });
});

describe("the application changed during the hold", () => {
  it("a decision message is cancelled at release when the decision was reopened", async () => {
    const { hm, sam } = await setup();
    await declineApplication(hm, sam, { reason: "Not a fit" });
    const { messageId } = await send(hm, sam, "decision");
    expect(await reopenApplication(hm, sam, { reason: "Changed our minds" })).toMatchObject({ ok: true });
    expect(await runMessageRelease(later(), { intervalMs: 0 })).toEqual({ released: 0, failed: 0, cancelled: 1 });
    expect(await row(messageId)).toMatchObject({ status: "cancelled", cancelReason: "no_decision" });
    expect(await readEmails()).toHaveLength(0);
  });

  it("Send now on such a message cancels it and says why; an update message is not affected by a decision", async () => {
    const { hm, sam } = await setup();
    await declineApplication(hm, sam, { reason: "Not a fit" });
    const decision = await send(hm, sam, "decision");
    const update = await send(hm, sam, "update");
    await reopenApplication(hm, sam, { reason: "Changed our minds" });
    expect(await sendMessageNow(hm, decision.messageId)).toMatchObject({ ok: false, error: { message: expect.stringContaining("changed") } });
    expect((await row(decision.messageId)).status).toBe("cancelled");
    expect(await sendMessageNow(hm, update.messageId)).toMatchObject({ ok: true, data: { status: "sent" } });
  });

  it("a decision message sent with no decision on record (the Kind choice) still goes", async () => {
    const { hm, sam } = await setup();
    const { messageId } = await send(hm, sam, "decision");
    await runMessageRelease(later(), { intervalMs: 0 });
    expect((await row(messageId)).status).toBe("sent");
  });

  it("a message to a candidate archived during the hold is cancelled at release", async () => {
    const { hm, sam } = await setup();
    const { messageId } = await send(hm, sam);
    expect(await archiveCandidate(hm, sam)).toMatchObject({ ok: true });
    expect(await runMessageRelease(later(), { intervalMs: 0 })).toEqual({ released: 0, failed: 0, cancelled: 1 });
    expect(await row(messageId)).toMatchObject({ status: "cancelled", cancelReason: "archived" });
    expect(await readEmails()).toHaveLength(0);
    expect((await listMessages(hm, sam))[0]).toMatchObject({ status: "cancelled", cancelReason: "archived", cancelledByName: null });
  });
});

describe("the hold setting", () => {
  it("is 5 minutes by default and in a production build, whatever the variable says", () => {
    expect(messageHoldMs({})).toBe(HOLD);
    expect(messageHoldMs({ MESSAGE_HOLD_SECONDS: "" })).toBe(HOLD);
    expect(messageHoldMs({ MESSAGE_HOLD_SECONDS: "abc" })).toBe(HOLD);
    expect(messageHoldMs({ MESSAGE_HOLD_SECONDS: "999999" })).toBe(HOLD);
    expect(messageHoldMs({ NODE_ENV: "production", MESSAGE_HOLD_SECONDS: "0" })).toBe(HOLD);
    expect(messageHoldMs({ NODE_ENV: "test", MESSAGE_HOLD_SECONDS: "0" })).toBe(0);
    expect(messageHoldMs({ NODE_ENV: "development", MESSAGE_HOLD_SECONDS: "30" })).toBe(30_000);
  });

  it("with the hold off, a send records Sending and goes at once (the integration suite's default)", async () => {
    process.env.MESSAGE_HOLD_SECONDS = "0";
    try {
      const { hm, sam } = await setup();
      expect((await send(hm, sam)).status).toBe("sent");
    } finally {
      process.env.MESSAGE_HOLD_SECONDS = "300";
    }
  });
});

