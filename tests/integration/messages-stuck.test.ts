// A stuck message can't send twice.

import { sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  listMessages,
  resendMessage,
  retryMessage,
  sendMessage,

  auditEvents,
  clearEmails,
  nonIdDetails,
  ownerDb,
  resetDatabase,
  ENUMS,
  setup,
  edited,
  messages,
  captured,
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

describe("story 6.10: a stuck message can't send twice", () => {
  beforeEach(async () => {
    email.override = null;
    await resetDatabase();
    await clearEmails();
  });
  afterEach(() => {
    email.override = null;
    vi.restoreAllMocks();
  });

  /** A message delivered but never settled (the settle failed): it stays Sending, created and last tried `age` ago. */
  async function stuck(hm: Awaited<ReturnType<typeof setup>>["hm"], sam: string, age: string) {
    vi.spyOn(console, "error").mockImplementation(() => {});
    history.failNext = true;
    const sent = await sendMessage(hm, sam, edited());
    if (!sent.ok || sent.data.status !== "sending") throw new Error("expected a stuck message");
    await ownerDb().execute(sql`UPDATE message SET updated_at = now() - ${age}::interval, created_at = now() - ${age}::interval WHERE id = ${sent.data.messageId}`);
    await clearEmails();
    return sent.data.messageId;
  }

  it("a same-key retry chain can't outrun the window: created 25 hours ago, last tried 2 hours ago, plain retry refused", async () => {
    const { hm, sam } = await setup();
    const id = await stuck(hm, sam, "2 hours");
    await ownerDb().execute(sql`UPDATE message SET created_at = now() - interval '25 hours' WHERE id = ${id}`);
    expect((await listMessages(hm, sam))[0]).toMatchObject({ retryable: false, resendable: true });
    expect(await retryMessage(hm, id)).toMatchObject({ ok: false });
    expect(await captured()).toHaveLength(0);
  });

  it("Sending 22 hours: plain retry sends with the same key", async () => {
    const { hm, sam } = await setup();
    const id = await stuck(hm, sam, "22 hours");
    expect((await listMessages(hm, sam))[0]).toMatchObject({ retryable: true, resendable: false, unconfirmed: true });
    expect(await retryMessage(hm, id)).toEqual({ ok: true, data: { messageId: id, status: "sent" } });
    expect((await messages())[0]).toMatchObject({ status: "sent", attempts: 2, idempotencyKey: id });
    expect((await captured())[0]).toMatchObject({ idempotencyKey: id });
    const [retried] = (await auditEvents()).filter((e) => e.action === "message.retried");
    expect(retried.details).not.toHaveProperty("confirmedUnreceived");
    // A confirmed resend is not for this message.
    expect(await resendMessage(hm, id, true)).toMatchObject({ ok: false, error: { code: "invalid_input" } });
  });

  it("Sending 23 hours: plain retry refused, nothing sent; shown as resendable", async () => {
    const { hm, sam } = await setup();
    const id = await stuck(hm, sam, "23 hours");
    expect((await listMessages(hm, sam))[0]).toMatchObject({ retryable: false, resendable: true, unconfirmed: true });
    expect(await retryMessage(hm, id)).toEqual({
      ok: false,
      error: { code: "invalid_input", message: expect.stringContaining("may have reached the candidate") },
    });
    expect((await messages())[0]).toMatchObject({ status: "sending", attempts: 1, idempotencyKey: id });
    expect(await captured()).toHaveLength(0);
    expect((await auditEvents()).filter((e) => e.action === "message.retried" && e.outcome === "allowed")).toHaveLength(0);
  });

  it("Sending 30 hours: the confirmed resend uses a new key and records confirmedUnreceived", async () => {
    const { hm, sam, role } = await setup();
    const id = await stuck(hm, sam, "30 hours");
    // Not confirmed: refused before anything is recorded.
    expect(await resendMessage(hm, id, false)).toMatchObject({ ok: false, error: { code: "invalid_input", fields: { confirmed: expect.any(String) } } });
    expect(await resendMessage(hm, id, "true")).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    expect(await captured()).toHaveLength(0);

    expect(await resendMessage(hm, id, true)).toEqual({ ok: true, data: { messageId: id, status: "sent" } });
    expect((await messages())[0]).toMatchObject({ status: "sent", attempts: 2, idempotencyKey: `${id}/2` });
    const mail = await captured();
    expect(mail).toHaveLength(1);
    expect(mail[0]).toMatchObject({ idempotencyKey: `${id}/2`, to: "sam@example.org" });
    const events = (await auditEvents()).filter((e) => e.action === "message.retried");
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ outcome: "allowed", actorUserId: hm.userId, recordId: id });
    expect(events[0].details).toEqual({ applicationId: sam, roleId: role.id, kind: "update", fromStatus: "sending", attempts: 2, confirmedUnreceived: true });
    expect(nonIdDetails(events[0].details, ENUMS)).toEqual([]);
    // Sent now: neither path sends it again.
    expect(await resendMessage(hm, id, true)).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    expect(await retryMessage(hm, id)).toMatchObject({ ok: false, error: { code: "invalid_input" } });
  });

  it("a Failed message is retried as before; a confirmed resend of it is refused", async () => {
    const { hm, sam } = await setup();
    vi.spyOn(console, "error").mockImplementation(() => {});
    email.override = async () => {
      throw new Error("down");
    };
    const first = await sendMessage(hm, sam, edited());
    if (!first.ok) throw new Error("send failed");
    email.override = null;
    const id = first.data.messageId;
    await ownerDb().execute(sql`UPDATE message SET updated_at = now() - interval '30 hours' WHERE id = ${id}`);
    expect((await listMessages(hm, sam))[0]).toMatchObject({ retryable: true, resendable: false });
    expect(await resendMessage(hm, id, true)).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    expect(await retryMessage(hm, id)).toMatchObject({ ok: true, data: { status: "sent" } });
    expect((await messages())[0]).toMatchObject({ attempts: 2, idempotencyKey: id });
  });

  it("an interviewer is refused the resend, recorded; nothing sent", async () => {
    const { hm, chad, sam } = await setup();
    const id = await stuck(hm, sam, "30 hours");
    expect(await resendMessage(chad, id, true)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    const refused = (await auditEvents()).filter((e) => e.outcome === "refused");
    expect(refused.map((e) => [e.action, e.actorUserId, e.details])).toEqual([["message.retried", chad.userId, { permission: "message.send" }]]);
    expect((await listMessages(chad, sam))[0]).toMatchObject({ status: "sending", resendable: true });
    expect((await messages())[0]).toMatchObject({ status: "sending", attempts: 1 });
    expect(await captured()).toHaveLength(0);
  });
});
