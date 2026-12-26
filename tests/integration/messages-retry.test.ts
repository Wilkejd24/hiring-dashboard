// Trying again, permissions and the history.

import { eq, sql } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import {
  draftMessage,
  listMessages,
  retryMessage,
  sendMessage,

  messageTemplate,
  EmailRefusedError,
  user,
  getDb,
  actorFor,
  addCandidateOk,
  addUser,
  auditEvents,
  nonIdDetails,
  ownerDb,
  APPLICATION_UPDATE,
  ENUMS,
  setup,
  EDITED,
  edited,
  deferred,
  messages,
  historyOf,
  captured,
  suiteHooks,
} from "./messages-setup";

/**
 * Story 5.1 (E05-REQ-01..17, 40, INV-8, INV-9, AD-25): send a message from
 * the profile. Email goes to the capture transport; failures come from a
 * mocked `sendEmail`. Tests never reach Resend.
 */

const email = vi.hoisted(() => ({
  /** null: the real (capture) transport. Otherwise runs instead of sending. */
  override: null as null | (() => Promise<{ id: string | null }>),
}));

vi.mock("@/data/platform/email", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/data/platform/email")>();
  return {
    ...real,
    sendEmail: vi.fn(async (message: Parameters<typeof real.sendEmail>[0]) => (email.override ? email.override() : real.sendEmail(message))),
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

describe("messages", () => {
  suiteHooks({ email });

  it("E05-REQ-12: Try again on a Failed message: same row, attempts 2, same idempotency key, message.retried, then Sent", async () => {
    const { hm, sam } = await setup();
    vi.spyOn(console, "error").mockImplementation(() => {});
    email.override = async () => {
      throw new Error("down");
    };
    const first = await sendMessage(hm, sam, edited());
    if (!first.ok) throw new Error("send failed");
    email.override = null;

    const retried = await retryMessage(hm, first.data.messageId);
    expect(retried).toEqual({ ok: true, data: { messageId: first.data.messageId, status: "sent" } });
    const rows = await messages();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: first.data.messageId, status: "sent", failure: null, attempts: 2 });
    expect((await captured())[0]).toMatchObject({ idempotencyKey: first.data.messageId, to: "sam@example.org", text: EDITED.body });

    const events = (await auditEvents()).filter((e) => e.action.startsWith("message."));
    expect(events.map((e) => e.action)).toEqual(["message.created", "message.failed", "message.retried", "message.delivered"]);
    expect(events[2].details).toMatchObject({ applicationId: sam, kind: "update", fromStatus: "failed", attempts: 2 });
    for (const e of events) expect(nonIdDetails(e.details, ENUMS)).toEqual([]);
    expect((await historyOf(sam)).filter((h) => h.kind.startsWith("message_")).map((h) => h.kind)).toEqual(["message_failed", "message_sent"]);

    // Sent now: a second retry is refused.
    expect(await retryMessage(hm, first.data.messageId)).toMatchObject({ ok: false, error: { code: "invalid_input", message: expect.stringContaining("already sent") } });
  });

  it("E05-REQ-12, AD-25: a Sending message is retried only once 10 minutes old (shown unconfirmed); a late answer to the first attempt changes nothing", async () => {
    const { hm, sam } = await setup();
    // The first attempt hangs in the email service: the row stays Sending.
    const firstAttempt = deferred<{ id: string | null }>();
    email.override = () => firstAttempt.promise;
    const pending = sendMessage(hm, sam, edited());
    await vi.waitFor(async () => expect(await messages()).toHaveLength(1));
    const [row] = await messages();
    expect(row.status).toBe("sending");
    expect((await listMessages(hm, sam))[0]).toMatchObject({ retryable: false, unconfirmed: false });

    expect(await retryMessage(hm, row.id)).toMatchObject({ ok: false, error: { code: "invalid_input", message: expect.stringContaining("already sent") } });
    await ownerDb().execute(sql`UPDATE message SET updated_at = now() - interval '11 minutes' WHERE id = ${row.id}`);
    expect((await listMessages(hm, sam))[0]).toMatchObject({ retryable: true, unconfirmed: true });

    email.override = async () => ({ id: "provider-retry" });
    expect(await retryMessage(hm, row.id)).toMatchObject({ ok: true, data: { status: "sent" } });
    // A stale Sending retry keeps the key: a lost answer must not deliver twice.
    expect((await messages())[0]).toMatchObject({ status: "sent", attempts: 2, providerId: "provider-retry", idempotencyKey: row.id });

    // Now the first attempt answers late: it settles nothing.
    firstAttempt.resolve({ id: "provider-first" });
    expect(await pending).toMatchObject({ ok: true });
    expect((await messages())[0]).toMatchObject({ status: "sent", attempts: 2, providerId: "provider-retry" });
    expect((await historyOf(sam)).filter((h) => h.kind === "message_sent")).toHaveLength(1);
    expect((await auditEvents()).filter((e) => e.action === "message.delivered")).toHaveLength(1);
  });

  it("E05-REQ-12: a retry after `refused` gets a new idempotency key; after `unreachable` it keeps the old one", async () => {
    const { hm, sam } = await setup();
    vi.spyOn(console, "error").mockImplementation(() => {});
    email.override = async () => {
      throw new EmailRefusedError("validation_error");
    };
    const refused = await sendMessage(hm, sam, edited());
    if (!refused.ok) throw new Error("send failed");
    email.override = async () => {
      throw new Error("down");
    };
    expect(await retryMessage(hm, refused.data.messageId)).toMatchObject({ ok: true, data: { status: "failed" } });
    const id = refused.data.messageId;
    expect((await messages())[0]).toMatchObject({ attempts: 2, failure: "unreachable", idempotencyKey: `${id}/2` });
    email.override = null;
    expect(await retryMessage(hm, id)).toMatchObject({ ok: true, data: { status: "sent" } });
    expect((await messages())[0]).toMatchObject({ attempts: 3, status: "sent", idempotencyKey: `${id}/2` });
    expect((await captured())[0]).toMatchObject({ idempotencyKey: `${id}/2` });
  });

  it("the same dialog's Send twice records and sends once; its id on another application is not_found", async () => {
    const { hm, sam, role } = await setup();
    const once = edited();
    const first = await sendMessage(hm, sam, once);
    expect(first).toMatchObject({ ok: true, data: { messageId: once.messageId, status: "sent" } });
    expect(await sendMessage(hm, sam, once)).toEqual({ ok: true, data: { messageId: once.messageId, status: "sent" } });
    expect(await messages()).toHaveLength(1);
    expect(await captured()).toHaveLength(1);
    expect((await auditEvents()).filter((e) => e.action === "message.created")).toHaveLength(1);

    const other = await addCandidateOk(hm, role.id, { name: "Ana Other", email: "ana@example.org" });
    expect(await sendMessage(hm, other, once)).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await messages()).toHaveLength(1);
    expect(await sendMessage(hm, sam, { ...EDITED })).toMatchObject({ ok: false, error: { code: "invalid_input", fields: { messageId: expect.any(String) } } });
  });

  it("a subject with a line break is refused; a retired template is not_found at send", async () => {
    const { hm, sam } = await setup();
    expect(await sendMessage(hm, sam, { ...edited(), subject: "One\nTwo" })).toMatchObject({
      ok: false,
      error: { fields: { subject: "Keep the subject on one line." } },
    });
    await ownerDb().update(messageTemplate).set({ retiredAt: new Date() }).where(eq(messageTemplate.id, APPLICATION_UPDATE));
    expect(await sendMessage(hm, sam, edited())).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await messages()).toHaveLength(0);
  });

  it("an admin can send", async () => {
    const { sam } = await setup();
    const admin = actorFor(await addUser({ email: "ada@example.org", name: "Ada Admin", appRole: "admin" }));
    expect(await sendMessage(admin, sam, edited())).toMatchObject({ ok: true, data: { status: "sent" } });
    expect((await messages())[0]).toMatchObject({ sentBy: admin.userId, replyTo: "ada@example.org" });
  });

  it("AD-25: the send happened but its settle failed: ok with status sending, row stays Sending, logged with ids only", async () => {
    const { hm, sam } = await setup();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    history.failNext = true;
    const result = await sendMessage(hm, sam, edited());
    expect(result).toMatchObject({ ok: true, data: { status: "sending" } });
    if (!result.ok) return;
    expect((await messages())[0]).toMatchObject({ status: "sending", sentAt: null });
    expect(await captured()).toHaveLength(1);
    expect(log).toHaveBeenCalledWith("message.settle_failed", { messageId: result.data.messageId, error: "Error" });
    expect(JSON.stringify(log.mock.calls)).not.toContain("example.org");
  });

  it("E05-REQ-40, D7: an interviewer is refused send, retry and draft (recorded) and still sees the messages", async () => {
    const { hm, chad, sam } = await setup();
    const sent = await sendMessage(hm, sam, edited());
    if (!sent.ok) throw new Error("send failed");

    expect(await sendMessage(chad, sam, edited())).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await retryMessage(chad, sent.data.messageId)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await draftMessage(chad, sam, APPLICATION_UPDATE)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    const refused = (await auditEvents()).filter((e) => e.outcome === "refused");
    expect(refused.map((e) => [e.action, e.actorUserId, e.details])).toEqual([
      ["message.created", chad.userId, { permission: "message.send" }],
      ["message.retried", chad.userId, { permission: "message.send" }],
      ["message.drafted", chad.userId, { permission: "message.send" }],
    ]);
    expect(await messages()).toHaveLength(1);

    const list = await listMessages(chad, sam);
    expect(list).toEqual([
      expect.objectContaining({ id: sent.data.messageId, kind: "update", subject: EDITED.subject, body: EDITED.body, status: "sent", senderName: "Justin Wilke", toEmail: "sam@example.org" }),
    ]);
  });

  it("E05-REQ-13: messages newest first with kind, subject, status, sender and time", async () => {
    const { hm, sam } = await setup();
    await sendMessage(hm, sam, { ...edited(), subject: "First" });
    await sendMessage(hm, sam, { ...edited(), subject: "Second", kind: "decision" });
    const list = await listMessages(hm, sam);
    expect(list.map((m) => [m.subject, m.kind, m.status, m.senderName])).toEqual([
      ["Second", "decision", "sent", "Justin Wilke"],
      ["First", "update", "sent", "Justin Wilke"],
    ]);
    expect(list[0].createdAt).toBeInstanceOf(Date);
  });

  it("AD-25: a demotion between record and settle still settles the delivered message, as the sender", async () => {
    const { hm, hmRow, sam } = await setup();
    email.override = async () => {
      await getDb().update(user).set({ appRole: "interviewer" }).where(eq(user.id, hmRow.id));
      return { id: "provider-1" };
    };
    expect(await sendMessage(hm, sam, edited())).toMatchObject({ ok: true, data: { status: "sent" } });
    expect((await messages())[0]).toMatchObject({ status: "sent", providerId: "provider-1" });
    const [delivered] = (await auditEvents()).filter((e) => e.action === "message.delivered");
    expect(delivered).toMatchObject({ actorUserId: hm.userId, outcome: "allowed" });
  });
});
