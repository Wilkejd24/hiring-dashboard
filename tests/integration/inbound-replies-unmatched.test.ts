// Mail that matches nothing, failures and setup.

import { sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { describe, expect, it, vi } from "vitest";
import {
  recordEmailEvent,
  sendMessage,
  getToday,
  setInboundMailForTests,
  inboundEmail,
  FORWARDS_PER_DAY,
  needsReasons,
  ownerDb,
  readEmails,
  DOMAIN,
  PDF,
  fake,
  attachment,
  receive,
  setup,
  written,
  replies,
  outcomes,
  setUpFile,
} from "./inbound-replies-setup";

setUpFile();

describe("mail that matches nothing", () => {
  it("is forwarded from jobs@ and unknown reply addresses; anything else is dropped and only counted", async () => {
    await setup();
    await receive(`jobs@${DOMAIN}`, { text: "Question about the job" }, { from: "new@person.test", subject: "Question" });
    await receive(`r-${"a".repeat(26)}@${DOMAIN}`);
    await receive(`sales@${DOMAIN}`);
    const sent = (await readEmails()) as unknown as { to: string; replyTo: string; subject: string; headers: Record<string, string> }[];
    expect(sent.map((m) => m.to)).toEqual(["office@example.org", "office@example.org"]);
    expect(sent[0]).toMatchObject({ replyTo: "new@person.test", subject: "Fwd: Question", headers: { "Auto-Submitted": "auto-generated" } });
    expect(await outcomes()).toEqual(["dropped", "forwarded", "forwarded"]);
  });

  it("does not loop: our own mail and the mailbox's automatic answers are not sent on", async () => {
    await setup();
    await receive(`jobs@${DOMAIN}`, { headers: { "x-hiring-dashboard": "1" } });
    await receive(`jobs@${DOMAIN}`, { headers: { "auto-submitted": "auto-replied" } }, { from: "office@example.org" });
    await receive(`jobs@${DOMAIN}`, {}, { from: `jobs@${DOMAIN}` });
    expect(await readEmails()).toEqual([]);
    expect(await outcomes()).toEqual(["dropped", "dropped", "dropped"]);
  });

  it("never fetches a file its name rules out", async () => {
    const { hm, sam } = await setup();
    const address = await written(hm, sam);
    const download = vi.fn(fake.download);
    setInboundMailForTests({ ...fake, download });
    await receive(address, { attachments: [attachment("a.zip", PDF), attachment("b.gif", PDF)] });
    expect(download).not.toHaveBeenCalled();
    expect((await replies())[0].files.map((f) => f.documentId)).toEqual([null, null]);
  });

  it("holds the limit when many arrive at once", async () => {
    await setup();
    await Promise.all(Array.from({ length: FORWARDS_PER_DAY + 5 }, () => receive(`jobs@${DOMAIN}`)));
    expect(await readEmails()).toHaveLength(FORWARDS_PER_DAY);
  });

  it("stops at the daily limit and says so on Today", async () => {
    const { hm } = await setup();
    const notForwarded = async () => (await getToday(hm)).extras.some((x) => x.key === "not-forwarded");
    await ownerDb()
      .insert(inboundEmail)
      .values(Array.from({ length: FORWARDS_PER_DAY }, (_, i) => ({ providerEmailId: `old-${i}`, outcome: "forwarded" })));
    expect((await receive(`jobs@${DOMAIN}`)).answer.status).toBe(200);
    expect(await readEmails()).toEqual([]);
    expect(await notForwarded()).toBe(true);
  });
});

describe("failures and setup", () => {
  it("asks for the event again when the mail can't be read, and owns up to it a day later", async () => {
    const { hm, sam } = await setup();
    const notForwarded = async (now?: Date) => (await getToday(hm, now)).extras.some((x) => x.key === "not-forwarded");
    const address = await written(hm, sam);
    setInboundMailForTests({ ...fake, get: async () => Promise.reject(new Error("down")) });
    const first = await receive(address);
    expect(first.answer.status).toBe(503);
    expect(await outcomes()).toEqual(["pending"]);
    expect(await notForwarded()).toBe(false);
    expect(await notForwarded(new Date(Date.now() + 25 * 3_600_000))).toBe(true);
    setInboundMailForTests(fake);
    expect((await recordEmailEvent(first.headers, first.body)).status).toBe(200);
    expect(await replies()).toHaveLength(1);
  });

  it("does nothing while no receiving domain is set, and refuses an unsigned event", async () => {
    const { sam, hm } = await setup();
    const address = await written(hm, sam);
    vi.stubEnv("EMAIL_INBOUND_DOMAIN", "");
    expect((await receive(address)).answer).toEqual({ status: 200, recorded: false });
    expect(await outcomes()).toEqual([]);
    const forged = await recordEmailEvent(new Headers(), JSON.stringify({ type: "email.received", data: { email_id: "x", to: [address] } }));
    expect(forged.status).toBe(401);
  });

  it("a held send-later message is on Needs you until it is dealt with", async () => {
    const { hm, sam } = await setup();
    const sent = await sendMessage(hm, sam, { messageId: uuidv7(), templateId: null, kind: "update", subject: "Hello", body: "Hi Sam" });
    if (!sent.ok) throw new Error("send");
    await ownerDb().execute(
      sql`update message set status = 'scheduled', send_after = now(), scheduled_for = now(), held_reason = 'address_changed', sent_at = null where id = ${sent.data.messageId}`,
    );
    const keys = async () => (await needsReasons(hm)).map((x) => x.key);
    expect(await keys()).toContain("message_held");
    const { cancelMessage } = await import("@/data/access/messages");
    expect((await cancelMessage(hm, sent.data.messageId)).ok).toBe(true);
    expect(await keys()).not.toContain("message_held");
  });
});
