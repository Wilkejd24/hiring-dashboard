// A corrected address is used: nothing goes to the old one.

import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { HOLD, later, listMessages, ownerDb, readEmails, retryMessage, row, runMessageRelease, send, sendMessageNow, setUpFile, setup, getRole, message } from "./message-hold-setup";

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

const { person } = await import("@/data/core/schema");
const { getApplicationNeedsYou } = await import("@/data/access/application-needs");
const { logContact } = await import("@/data/access/messages");
const { churchDate, messageCancelText } = await import("@/data/comms/model");

type Setup = Awaited<ReturnType<typeof setup>>;

const readdress = (address: string | null) => ownerDb().update(person).set({ email: address }).where(eq(person.email, "sam@example.org"));

const shown = async (s: Setup) => ((await getRole(s.hm, s.role.id))!.needsYou[s.sam] ?? []).some((r) => r.key === "message_failed");

describe("the address changed inside the undo window", () => {
  it("the tick cancels it with the reason, sends nothing, and it is shown until a new one goes", async () => {
    const s = await setup();
    const { messageId } = await send(s.hm, s.sam);
    await readdress("sam.new@example.org");
    expect(await runMessageRelease(later())).toMatchObject({ released: 0, cancelled: 1 });
    expect(await row(messageId)).toMatchObject({ status: "cancelled", cancelReason: "address_changed" });
    expect(await readEmails()).toHaveLength(0);
    expect(await shown(s)).toBe(true);
    const next = await send(s.hm, s.sam);
    await runMessageRelease(new Date(Date.now() + HOLD + 60_000), { intervalMs: 0 });
    expect(await row(next.messageId)).toMatchObject({ status: "sent", toEmail: "sam.new@example.org" });
    expect(await shown(s)).toBe(false);
  });

  it("the profile says why, and it is under Needs you there too until a contact is logged", async () => {
    const s = await setup();
    const { messageId } = await send(s.hm, s.sam);
    await readdress("sam.new@example.org");
    expect(await sendMessageNow(s.hm, messageId)).toMatchObject({ ok: false });
    const [item] = await listMessages(s.hm, s.sam);
    expect(messageCancelText(item.cancelReason)).toBe("Cancelled: the candidate's email address changed");
    const profile = () => getApplicationNeedsYou(s.hm, s.sam, s.role.id, { archived: false, outcome: null, rating: null, noContact: false, votes: {} as never });
    expect((await profile()).map((r) => r.label)).toContain("Message failed");
    expect(await logContact(s.hm, s.sam, { contactedOn: churchDate(new Date()), way: "phone", isDecision: false })).toMatchObject({ ok: true });
    expect((await profile()).map((r) => r.label)).not.toContain("Message failed");
    expect(await shown(s)).toBe(false);
  });

  it("one already replaced by a message to the new address is not shown when the tick stops it", async () => {
    const s = await setup();
    await send(s.hm, s.sam);
    await readdress("sam.new@example.org");
    const next = await send(s.hm, s.sam);
    expect(await sendMessageNow(s.hm, next.messageId)).toMatchObject({ data: { status: "sent" } });
    expect(await runMessageRelease(later())).toMatchObject({ cancelled: 1 });
    expect(await shown(s)).toBe(false);
  });

  it("Send now is refused too", async () => {
    const s = await setup();
    const { messageId } = await send(s.hm, s.sam);
    await readdress("sam.new@example.org");
    expect(await sendMessageNow(s.hm, messageId)).toMatchObject({ ok: false });
    expect(await readEmails()).toHaveLength(0);
  });

  it("a change of capital letters is not a change", async () => {
    const s = await setup();
    await send(s.hm, s.sam);
    await readdress("Sam@Example.org");
    expect(await runMessageRelease(later())).toMatchObject({ released: 1, cancelled: 0 });
  });
});

describe("Try again after the address changed", () => {
  async function failed(s: Setup) {
    email.refuse.add("sam@example.org");
    const { messageId } = await send(s.hm, s.sam);
    await runMessageRelease(later());
    email.refuse.clear();
    return messageId;
  }

  it("is refused, says to write a new message, and offers no button", async () => {
    const s = await setup();
    const messageId = await failed(s);
    await readdress("sam.new@example.org");
    expect((await listMessages(s.hm, s.sam))[0]).toMatchObject({ retryable: false, resendable: false, retryBlocked: "address_changed" });
    expect(await retryMessage(s.hm, messageId)).toMatchObject({ ok: false, error: { message: expect.stringContaining("Write a new message") } });
    expect(await readEmails()).toHaveLength(0);
    expect((await ownerDb().select().from(message))[0]).toMatchObject({ attempts: 1 });
  });

  it("still works when only the capital letters changed", async () => {
    const s = await setup();
    const messageId = await failed(s);
    await readdress("SAM@example.org");
    expect(await retryMessage(s.hm, messageId)).toMatchObject({ data: { status: "sent" } });
  });
});
