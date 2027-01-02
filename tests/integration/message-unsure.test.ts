// An email that may have gone out (`unreachable`) is never sent twice without asking.

import { eq, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { beforeEach, describe, expect, it, vi } from "vitest";

const email = vi.hoisted(() => ({ fail: null as null | "refused" | "unreachable" | "key_used" }));

vi.mock("@/data/platform/email", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/data/platform/email")>();
  return {
    ...real,
    sendEmail: vi.fn(async (message: Parameters<typeof real.sendEmail>[0]) => {
      if (email.fail === "refused") throw new real.EmailRefusedError("validation_error");
      if (email.fail === "key_used") throw new real.EmailKeyUsedError();
      if (email.fail) throw new Error("down");
      return real.sendEmail(message);
    }),
  };
});

const { APPLICATION_UPDATE, captured, clearEmails, historyOf, listMessages, message, messages, ownerDb, resendMessage, resetDatabase, retryMessage, sendMessage, setup } = await import("./messages-setup");
const { sendDecisionBatch, listDecisionRecipients } = await import("@/data/access/messages");
const { chooseNoMessage } = await import("@/data/access/no-message");
const { declineApplication } = await import("@/data/access/moves");
const { changeRoleStatus } = await import("@/data/access/roles");
const { listContacts } = await import("@/data/access/messages");

type Setup = Awaited<ReturnType<typeof setup>>;

beforeEach(async () => {
  email.fail = null;
  await resetDatabase();
  await clearEmails();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

async function sendWith(s: Setup, fail: NonNullable<typeof email.fail>, kind: "update" | "decision" = "update") {
  email.fail = fail;
  const result = await sendMessage(s.hm, s.sam, { messageId: uuidv7(), templateId: kind === "update" ? APPLICATION_UPDATE : null, kind, subject: "Hello", body: "Hi Sam" });
  email.fail = null;
  if (!result.ok) throw new Error(result.error.message);
  return result.data;
}

const age = (id: string, hours: number) =>
  ownerDb().execute(sql`UPDATE message SET created_at = now() - make_interval(hours => ${hours}), updated_at = now() - interval '1 hour' WHERE id = ${id}`);

describe("a message the email service never answered for", () => {
  it("is reported as unsure, and within the window goes again in one press with the same key", async () => {
    const s = await setup();
    const sent = await sendWith(s, "unreachable");
    expect(sent).toMatchObject({ status: "failed", unsure: true });
    expect((await historyOf(s.sam)).find((h) => h.kind === "message_failed")).toMatchObject({ fromValue: "unreachable" });
    await age(sent.messageId, 22);
    expect((await listMessages(s.hm, s.sam))[0]).toMatchObject({ retryable: true, resendable: false });
    expect(await retryMessage(s.hm, sent.messageId)).toMatchObject({ data: { status: "sent" } });
    expect((await captured())[0]).toMatchObject({ idempotencyKey: sent.messageId });
  });

  it("after the window only a confirmed resend sends it, with a new key", async () => {
    const s = await setup();
    const { messageId } = await sendWith(s, "unreachable");
    await age(messageId, 23);
    expect((await listMessages(s.hm, s.sam))[0]).toMatchObject({ retryable: false, resendable: true });
    expect(await retryMessage(s.hm, messageId)).toMatchObject({ ok: false, error: { message: expect.stringContaining("may have reached the candidate") } });
    expect(await captured()).toHaveLength(0);
    expect(await resendMessage(s.hm, messageId, true)).toMatchObject({ data: { status: "sent" } });
    expect((await captured())[0]).toMatchObject({ idempotencyKey: `${messageId}/2` });
  });

  it("the window of a send-later message counts from when it left, not from when it was written", async () => {
    const s = await setup();
    const { messageId } = await sendWith(s, "unreachable");
    await age(messageId, 40);
    await ownerDb().update(message).set({ scheduledFor: new Date(Date.now() - 3_600_000) }).where(eq(message.id, messageId));
    expect((await listMessages(s.hm, s.sam))[0]).toMatchObject({ retryable: true, resendable: false });
  });

  it("stays unsure when the same-key retry is refused, so it can't go again unasked later", async () => {
    const s = await setup();
    const { messageId } = await sendWith(s, "unreachable");
    email.fail = "refused";
    expect(await retryMessage(s.hm, messageId)).toMatchObject({ data: { status: "failed", unsure: true } });
    email.fail = null;
    expect((await messages())[0]).toMatchObject({ failure: "unreachable", idempotencyKey: messageId });
  });

  it("a refused one is not unsure and never needs confirming", async () => {
    const s = await setup();
    const sent = await sendWith(s, "refused");
    expect(sent).not.toHaveProperty("unsure");
    await age(sent.messageId, 30);
    expect((await listMessages(s.hm, s.sam))[0]).toMatchObject({ retryable: true, resendable: false });
  });

  it("a key the service already took means the email went: Sent", async () => {
    const s = await setup();
    const { messageId } = await sendWith(s, "unreachable");
    email.fail = "key_used";
    expect(await retryMessage(s.hm, messageId)).toMatchObject({ data: { status: "sent" } });
    expect((await messages())[0]).toMatchObject({ status: "sent", providerId: null, failure: null });
  });

  it("a decision one is not sent again by the batch; a refused one is", async () => {
    const s = await setup();
    await declineApplication(s.hm, s.sam, { reason: "Not a fit" });
    await changeRoleStatus(s.hm, s.role.id, { status: "closed" });
    const { messageId } = await sendWith(s, "unreachable", "decision");
    const listed = async () => listDecisionRecipients(s.hm, s.role.id);
    expect(await listed()).toMatchObject({ recipients: [{ applicationId: s.sam, unconfirmed: true }] });
    const batch = await sendDecisionBatch(s.hm, s.role.id, { outcome: "declined", templateId: null, subject: "About your application", body: "Hi", recipients: [{ applicationId: s.sam, messageId: uuidv7() }] }, { intervalMs: 0 });
    expect(batch).toMatchObject({ data: { results: [{ result: "unconfirmed" }] } });
    expect(await captured()).toHaveLength(0);
    await ownerDb().update(message).set({ failure: "refused" }).where(eq(message.id, messageId));
    expect(await listed()).toMatchObject({ recipients: [{ unconfirmed: false }] });
  });

  it("choosing to send nothing afterwards leaves no message on its way", async () => {
    const s = await setup();
    await declineApplication(s.hm, s.sam, { reason: "Not a fit" });
    await sendWith(s, "unreachable", "decision");
    expect(await chooseNoMessage(s.hm, s.sam)).toMatchObject({ ok: true });
    expect((await listContacts(s.hm, s.sam)).noMessage).toMatchObject({ onItsWay: false });
  });
});
