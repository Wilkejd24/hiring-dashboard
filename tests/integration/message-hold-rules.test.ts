// What counts, what isn't held, batches, changes and the setting.

import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { describe, expect, it, vi } from "vitest";
import {
  COMMS_ACTOR,
  archiveCandidate,
  cancelDecisionBatch,
  cancelMessage,
  listContacts,
  listMessages,
  queueSystemMessageTx,
  runMessageRelease,
  sendDecisionBatch,
  sendMessageNow,
  declineApplication,
  reopenApplication,
  changeRoleStatus,
  getRole,
  messageHoldMs,

  application,
  churchDate,
  getDb,
  addCandidateOk,
  auditEvents,
  nonIdDetails,
  ownerDb,
  readEmails,
  NOT_MOVING_FORWARD,
  ENUMS,
  HOLD,
  later,
  setup,

  send,
  rows,
  row,
  setUpFile,
} from "./message-hold-setup";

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

setUpFile({ email });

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
