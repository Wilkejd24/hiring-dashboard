import { createHmac } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InboundMail, ReceivedAttachment, ReceivedEmail } from "@/data/platform/inbound-email";

/**
 * Epic 16, story 3: a candidate's emailed reply lands on their profile and a copy goes to whoever wrote; mail that
 * matches nothing is forwarded or dropped, never written against a person. Mail is matched by the private address
 * only, and everything in it is treated as untrusted.
 */

const { recordEmailEvent } = await import("@/data/access/email-events");
const { listReplies, sendMessage } = await import("@/data/access/messages");
const { getToday } = await import("@/data/access/today");
const { listDocuments } = await import("@/data/access/documents");
const { archiveCandidate } = await import("@/data/access/candidates");
const { applicantViewTx } = await import("@/data/hiring/applicant-links");
const { deleteApplicationDataTx } = await import("@/data/hiring/purge-delete");
const { setInboundMailForTests } = await import("@/data/platform/inbound-email");
const { memoryFileStore, setFileStoreForTests } = await import("@/data/platform/files");
const { inboundEmail, message, messageReply, replyAddress } = await import("@/data/comms/schema");
const { FORWARDS_PER_DAY } = await import("@/data/comms/inbound");
const { getDb } = await import("@/data/platform/db");
const { user } = await import("@/data/core/schema");
const { actorFor, needsReasons, addCandidateOk, addUser, auditEvents, clearEmails, openRole, ownerDb, readEmails, resetDatabase } = await import("./helpers");

const KEY = Buffer.from("inbound-test-signing-key-1234567");
const SECRET = `whsec_${KEY.toString("base64")}`;
const DOMAIN = "mail.example.org";
const PDF = new TextEncoder().encode("%PDF-1.4\nhello");

type Mail = Partial<ReceivedEmail> & { bytes?: Record<string, Uint8Array> };
const mailbox = new Map<string, Mail>();
const fake: InboundMail = {
  async get(id) {
    const m = mailbox.get(id);
    if (!m) throw new Error("no such mail");
    return { text: "Thursday works for me.", html: "", headers: {}, attachments: [], ...m };
  },
  async download(a, max) {
    const bytes = [...mailbox.values()].map((m) => m.bytes?.[a.downloadUrl]).find(Boolean)!;
    return bytes.byteLength > max ? null : bytes;
  },
};

const attachment = (name: string, bytes: Uint8Array): ReceivedAttachment => ({
  fileName: name,
  contentType: "application/octet-stream",
  inline: false,
  sizeBytes: bytes.byteLength,
  downloadUrl: `https://files.example/${name}`,
});

async function receive(to: string, mail: Mail = {}, opts: { id?: string; from?: string; subject?: string } = {}) {
  const id = opts.id ?? `em_${uuidv7()}`;
  mailbox.set(id, mail);
  const body = JSON.stringify({
    type: "email.received",
    created_at: new Date().toISOString(),
    data: { email_id: id, from: opts.from ?? "Sam Rivera <sam@example.org>", to: [to], subject: opts.subject ?? "Re: Hello" },
  });
  const msgId = `msg_${uuidv7()}`;
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHmac("sha256", KEY).update(`${msgId}.${timestamp}.${body}`).digest("base64");
  const headers = new Headers({ "webhook-id": msgId, "webhook-timestamp": timestamp, "webhook-signature": `v1,${signature}` });
  return { id, body, headers, answer: await recordEmailEvent(headers, body) };
}

async function setup() {
  const hm = actorFor(await addUser({ email: "justin@example.org", name: "Justin Wilke", appRole: "hiring_manager" }));
  const role = await openRole(hm, "Youth Pastor");
  const sam = await addCandidateOk(hm, role.id, { name: "Sam Rivera", email: "sam@example.org" });
  return { hm, role, sam };
}

/** Sends Sam a message and returns the private address its replies go to. */
async function written(hm: ReturnType<typeof actorFor>, app: string) {
  const sent = await sendMessage(hm, app, { messageId: uuidv7(), templateId: null, kind: "update", subject: "Hello", body: "Hi Sam" });
  if (!sent.ok) throw new Error(JSON.stringify(sent.error));
  const [row] = await ownerDb().select().from(message).where(eq(message.id, sent.data.messageId));
  await clearEmails();
  return row.replyTo!;
}

const replies = () => ownerDb().select().from(messageReply);
const outcomes = async () => (await ownerDb().select().from(inboundEmail)).map((r) => r.outcome).sort();

beforeEach(async () => {
  await resetDatabase();
  await clearEmails();
  mailbox.clear();
  setFileStoreForTests(memoryFileStore());
  setInboundMailForTests(fake);
  vi.stubEnv("EMAIL_INBOUND_DOMAIN", DOMAIN);
  vi.stubEnv("RESEND_INBOUND_API_KEY", "test-read-key");
  vi.stubEnv("EMAIL_REPLY_TO", "office@example.org");
  vi.stubEnv("EMAIL_WEBHOOK_SECRET", SECRET);
  vi.stubEnv("MESSAGE_HOLD_SECONDS", "0");
});
afterEach(() => {
  vi.unstubAllEnvs();
  setInboundMailForTests(null);
  setFileStoreForTests(null);
});

describe("reply addresses", () => {
  it("one unguessable address per candidate and sender; the sender's own address while receiving isn't set up", async () => {
    const { hm, sam } = await setup();
    const first = await written(hm, sam);
    expect(first).toMatch(/^r-[a-z2-7]{26}@mail\.example\.org$/);
    expect(await written(hm, sam)).toBe(first);
    vi.stubEnv("RESEND_INBOUND_API_KEY", "");
    expect(await written(hm, sam)).toBe("justin@example.org");
  });
});

describe("a reply", () => {
  it("story 19.1: no copy goes to a sender who has since lost candidate.view", async () => {
    const { hm, sam } = await setup();
    const address = await written(hm, sam);
    await ownerDb().update(user).set({ appRole: "staff" }).where(eq(user.id, hm.userId));
    expect((await receive(address)).answer.status).toBe(200);
    expect((await readEmails()).map((m) => m.to)).not.toContain("justin@example.org");
  });

  it("lands on the profile, emails the sender a copy, shows New reply until opened, and happens once", async () => {
    const { hm, sam } = await setup();
    const address = await written(hm, sam);
    const first = await receive(address.toUpperCase(), { text: "Thursday works.\n<img src=x onerror=alert(1)>" });
    expect(first.answer).toEqual({ status: 200, recorded: true });
    expect((await recordEmailEvent(first.headers, first.body)).status).toBe(200);

    const [copy, ...rest] = await readEmails();
    expect(rest).toEqual([]);
    expect(copy).toMatchObject({ to: "justin@example.org", replyTo: "sam@example.org", subject: "Reply from Sam Rivera: Re: Hello" });
    expect(copy.text).toContain(`Reply in the dashboard: http://localhost:3000/roles/`);
    expect(copy.text).toContain("isn't saved on their profile");
    expect(copy.html).toContain("&lt;img src=x");
    expect(copy.html).not.toContain("<img");
    // The private address never goes to staff: their own answer must not come back as the candidate's.
    expect(`${copy.text}${copy.html}`).not.toContain(address.split("@")[0]);

    const needs = async () => (await needsReasons(hm)).map((x) => x.key);
    expect(await needs()).toContain("new_reply");
    expect((await listReplies(hm, sam, false))[0]).toMatchObject({ isNew: true, otherAddress: false, fromEmail: "sam@example.org" });
    expect(await needs()).toContain("new_reply");
    await listReplies(hm, sam, true);
    expect(await needs()).not.toContain("new_reply");
    expect(await replies()).toHaveLength(1);

    const events = (await auditEvents()).filter((e) => e.action === "message.reply_received");
    expect(events).toHaveLength(1);
    expect(JSON.stringify(events)).not.toMatch(/sam@|Thursday|r-[a-z2-7]{26}/);
  });

  it("leaves the earlier email out of the staff copy and keeps the stored body whole", async () => {
    const { hm, sam } = await setup();
    const address = await written(hm, sam);
    const text = `Thursday works.\n\nOn Tue, Dec 22, 2026 at 9:14 AM Justin Wilke <${address}> wrote:\n\n> Earlier words from us`;
    await receive(address, { text });
    const [copy] = await readEmails();
    expect(copy.text).toContain("Thursday works.");
    expect(`${copy.text}${copy.html}`).toContain("is on the candidate");
    expect(`${copy.text}${copy.html}`).not.toContain("Earlier words from us");
    expect(`${copy.text}${copy.html}`).not.toContain(address.split("@")[0]);
    expect((await replies())[0].body).toBe(text);
  });

  it("never sends the candidate a copy of their reply, or anything else, even when a staff address is theirs", async () => {
    const { hm, sam } = await setup();
    const address = await written(hm, sam);
    // Sam's address on file is changed to the sender's own.
    await ownerDb().execute(sql`update person set email = 'justin@example.org' where email = 'sam@example.org'`);
    await receive(address, {}, { from: "sam@example.org" });
    expect(await readEmails()).toEqual([]);
    expect(await replies()).toHaveLength(1);
    expect((await listReplies(hm, sam, false))[0].isNew).toBe(true);
    // And the ordinary case: one email, to staff only, with nobody copied in.
    await ownerDb().execute(sql`update person set email = 'sam@example.org' where email = 'justin@example.org'`);
    await receive(address);
    const sent = (await readEmails()) as unknown as Record<string, unknown>[];
    expect(sent.map((m) => m.to)).toEqual(["justin@example.org"]);
    expect(Object.keys(sent[0])).not.toEqual(expect.arrayContaining(["cc", "bcc"]));
  });

  it("on a limited role, someone shut out gets no copy or Needs-you item: the lead does, or else an admin", async () => {
    const { role } = await setup();
    const other = actorFor(await addUser({ email: "lee@example.org", name: "Lee Manager", appRole: "hiring_manager" }));
    const app = await addCandidateOk(other, role.id, { name: "Ana Diaz", email: "ana@example.org" });
    const address = await written(other, app);
    await ownerDb().execute(sql`update role set limited_to_team = true where id = ${role.id}`);
    const lead = await addUser({ email: "pat@example.org", name: "Pat Lead", appRole: "hiring_manager" });
    await addUser({ email: "ada@example.org", name: "Ada Admin", appRole: "admin" });
    await ownerDb().execute(sql`update role set hiring_lead_id = ${lead.id} where id = ${role.id}`);

    await receive(address, {}, { from: "ana@example.org" });
    expect((await readEmails()).map((m) => m.to)).toEqual(["pat@example.org"]);
    const needs = (await needsReasons(other)).map((x) => x.key);
    expect(needs).not.toContain("new_reply");

    await clearEmails();
    await ownerDb().execute(sql`update role set hiring_lead_id = null where id = ${role.id}`);
    await receive(address, {}, { from: "ana@example.org" });
    expect((await readEmails()).map((m) => m.to)).toEqual(["ada@example.org"]);

    // Archived, the mail is passed to the same person and never to the shared mailbox.
    await clearEmails();
    const admin = actorFor((await ownerDb().execute<never>(sql`select id, name, email, app_role as "appRole" from "user" where email = 'ada@example.org'`)).rows[0]);
    expect((await archiveCandidate(admin, app)).ok).toBe(true);
    await receive(address, {}, { from: "ana@example.org" });
    expect((await readEmails()).map((m) => m.to)).toEqual(["ada@example.org"]);
  });

  it("is matched by the address, not by who it says it is from, and says when that differs", async () => {
    const { hm, sam } = await setup();
    const address = await written(hm, sam);
    await receive(address, {}, { from: "someone@else.test" });
    expect((await listReplies(hm, sam, false))[0]).toMatchObject({ otherAddress: true });
    // Sam's own address, but not a private one: it isn't put on any profile.
    await receive(`jobs@${DOMAIN}`);
    expect(await replies()).toHaveLength(1);
  });

  it("keeps the files that pass the upload checks, as documents, and names the others", async () => {
    const { hm, sam } = await setup();
    const address = await written(hm, sam);
    const bad = new TextEncoder().encode("MZ not a pdf");
    await receive(address, {
      attachments: [attachment("resume.pdf", PDF), attachment("fake.pdf", bad)],
      bytes: { "https://files.example/resume.pdf": PDF, "https://files.example/fake.pdf": bad },
    });
    const [reply] = await listReplies(hm, sam, false);
    expect(reply.files.map((f) => [f.fileName, f.documentId !== null])).toEqual([["resume.pdf", true], ["fake.pdf", false]]);
    expect((await listDocuments(hm, sam)).map((d) => d.fileName)).toEqual(["resume.pdf"]);
    // Staff see it; the candidate's own page doesn't list it as something they sent.
    const view = await getDb().transaction((tx) => applicantViewTx(tx, sam));
    expect(view!.documents).toEqual([]);
    const [copy] = (await readEmails()) as unknown as { attachments: { filename: string }[]; text: string }[];
    expect(copy.attachments.map((a) => a.filename)).toEqual(["resume.pdf"]);
    expect(copy.text).toContain("Not kept: fake.pdf");
  });

  it("an out-of-office is recorded and copied but is no New reply", async () => {
    const { hm, sam } = await setup();
    const address = await written(hm, sam);
    await receive(address, { headers: { "auto-submitted": "auto-replied" } });
    expect((await replies())[0].automatic).toBe(true);
    expect((await needsReasons(hm)).map((x) => x.key)).not.toContain("new_reply");
    expect(await readEmails()).toHaveLength(1);
  });

  it("for an archived candidate is only forwarded: nothing about them is written", async () => {
    const { hm, sam } = await setup();
    const address = await written(hm, sam);
    expect((await archiveCandidate(hm, sam)).ok).toBe(true);
    await receive(address);
    expect(await replies()).toEqual([]);
    expect((await readEmails()).map((m) => m.to)).toEqual(["office@example.org"]);
    expect(await outcomes()).toEqual(["forwarded"]);
  });

  it("for a deleted candidate is only forwarded, and delete takes the replies and addresses with it", async () => {
    const { hm, sam } = await setup();
    const address = await written(hm, sam);
    await receive(address);
    await clearEmails();
    await getDb().transaction((tx) => deleteApplicationDataTx(tx, sam));
    expect(await replies()).toEqual([]);
    expect(await ownerDb().select().from(replyAddress)).toEqual([]);
    await receive(address);
    expect((await readEmails()).map((m) => m.to)).toEqual(["office@example.org"]);
    expect(await replies()).toEqual([]);
  });
});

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
