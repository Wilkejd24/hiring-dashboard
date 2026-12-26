// Holding a message, cancelling it and sending it now.

import { v7 as uuidv7 } from "uuid";
import { describe, expect, it, vi } from "vitest";
import {
  cancelMessage,
  listMessages,
  runMessageRelease,
  sendMessage,
  sendMessageNow,
  retryMessage,

  applicationHistory,
  auditEvents,
  nonIdDetails,
  ownerDb,
  readEmails,
  ENUMS,
  HOLD,
  later,
  setup,
  input,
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
