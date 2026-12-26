// Shared setup for the reply tests.

import { createHmac } from "node:crypto";
import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { afterEach, beforeEach, vi } from "vitest";
import type { InboundMail, ReceivedAttachment, ReceivedEmail } from "@/data/platform/inbound-email";

/**
 * Epic 16, story 3: a candidate's emailed reply lands on their profile and a copy goes to whoever wrote; mail that
 * matches nothing is forwarded or dropped, never written against a person. Mail is matched by the private address
 * only, and everything in it is treated as untrusted.
 */

export const { recordEmailEvent } = await import("@/data/access/email-events");

export const { listReplies, sendMessage } = await import("@/data/access/messages");

export const { getToday } = await import("@/data/access/today");

export const { listDocuments } = await import("@/data/access/documents");

export const { archiveCandidate } = await import("@/data/access/candidates");

export const { applicantViewTx } = await import("@/data/hiring/applicant-links");

export const { deleteApplicationDataTx } = await import("@/data/hiring/purge-delete");

export const { setInboundMailForTests } = await import("@/data/platform/inbound-email");

export const { memoryFileStore, setFileStoreForTests } = await import("@/data/platform/files");

export const { inboundEmail, message, messageReply, replyAddress } = await import("@/data/comms/schema");

export const { FORWARDS_PER_DAY } = await import("@/data/comms/inbound");

export const { getDb } = await import("@/data/platform/db");

export const { user } = await import("@/data/core/schema");

export const { actorFor, needsReasons, addCandidateOk, addUser, auditEvents, clearEmails, openRole, ownerDb, readEmails, resetDatabase } = await import("./helpers");

export const KEY = Buffer.from("inbound-test-signing-key-1234567");

export const SECRET = `whsec_${KEY.toString("base64")}`;

export const DOMAIN = "mail.example.org";

export const PDF = new TextEncoder().encode("%PDF-1.4\nhello");

export type Mail = Partial<ReceivedEmail> & { bytes?: Record<string, Uint8Array> };

export const mailbox = new Map<string, Mail>();

export const fake: InboundMail = {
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

export const attachment = (name: string, bytes: Uint8Array): ReceivedAttachment => ({
  fileName: name,
  contentType: "application/octet-stream",
  inline: false,
  sizeBytes: bytes.byteLength,
  downloadUrl: `https://files.example/${name}`,
});

export async function receive(to: string, mail: Mail = {}, opts: { id?: string; from?: string; subject?: string } = {}) {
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

export async function setup() {
  const hm = actorFor(await addUser({ email: "justin@example.org", name: "Justin Wilke", appRole: "hiring_manager" }));
  const role = await openRole(hm, "Youth Pastor");
  const sam = await addCandidateOk(hm, role.id, { name: "Sam Rivera", email: "sam@example.org" });
  return { hm, role, sam };
}

/** Sends Sam a message and returns the private address its replies go to. */
export async function written(hm: ReturnType<typeof actorFor>, app: string) {
  const sent = await sendMessage(hm, app, { messageId: uuidv7(), templateId: null, kind: "update", subject: "Hello", body: "Hi Sam" });
  if (!sent.ok) throw new Error(JSON.stringify(sent.error));
  const [row] = await ownerDb().select().from(message).where(eq(message.id, sent.data.messageId));
  await clearEmails();
  return row.replyTo!;
}

export const replies = () => ownerDb().select().from(messageReply);

export const outcomes = async () => (await ownerDb().select().from(inboundEmail)).map((r) => r.outcome).sort();

export function setUpFile() {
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
}
