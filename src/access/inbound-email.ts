import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import {
  conversationTx,
  COPIES_PER_APPLICATION_PER_DAY,
  inboundDomain,
  inboundSeenTx,
  insertReplyTx,
  markCopySentTx,
  recordInboundTx,
  repliesTodayTx,
  REPLIES_PER_APPLICATION_PER_DAY,
  replyByProviderIdTx,
  type Conversation,
  applicationContactTx,
  activeStaffTx,
  standInsTx,
  takeForwardSlotTx,
} from "@/src/comms/inbound";
import { cleanLine, isAutomatic, replyText, type ReceivedEvent } from "@/src/comms/inbound-parse";
import type { ReplyFile } from "@/src/comms/model";
import { forwardEmail, LOOP_HEADER, replyCopyEmail } from "@/src/comms/reply-email";
import { staffBaseUrl } from "@/src/core/addresses";
import { acceptsByName, checkDocumentFile, cleanFileName, contentTypeFor, MAX_DOCUMENT_BYTES, type DocumentMediaType } from "@/src/core/document-types";
import { errorFields } from "@/src/core/log";
import { document } from "@/src/core/schema";
import { attachDocumentTx, storageKeyFor } from "@/src/hiring/documents";
import { getDb, type Tx } from "@/src/platform/db";
import { EmailRefusedError, sendEmail, type EmailAttachment, type EmailMessage } from "@/src/platform/email";
import { getFileStore } from "@/src/platform/files";
import { getInboundMail, type ReceivedAttachment, type ReceivedEmail } from "@/src/platform/inbound-email";
import { COMMS_ACTOR, recordSystemEvent } from "./index";
import { isRecordAllowed } from "./role-limit";

/**
 * Mail received for the dashboard (Epic 16, story 3), after `recordEmailEvent` has checked the signature. There is
 * no person and no permission: the request proves itself by its signature, and a reply proves which conversation it
 * belongs to by the private address it was sent to, never by who it says it is from.
 *
 * A reply goes on the candidate's profile and a copy to the staff member. Mail that matches nothing is forwarded to
 * the normal mailbox when it was sent to `jobs@` or to a reply address we no longer know (an archived or deleted
 * candidate's included, and nothing about them is written); anything else is dropped and counted.
 *
 * **The candidate never gets a copy of their own reply** (the hiring manager's rule), nor any "we got it" email: the
 * copy goes only to the staff member who wrote the message, and is not sent at all when the address it would go to is
 * the candidate's own or the one the reply came from. Someone who can no longer see the candidate (a limited role)
 * never gets it: the role's hiring lead does, or else an admin, and on a limited role the shared mailbox never does. `503` asks the
 * email service to deliver the event again later: nothing is lost by a failure here.
 */

export type InboundAnswer = { status: 200 | 503; recorded: boolean };

const KEPT_FILES = 5;
/** Files fetched from one email, kept or not (each is a request the Worker may only make so many of). */
const DOWNLOADS = 10;
const REPLY_FILES_BYTES = 25 * 1024 * 1024;
/** Attached to an outgoing email, all files together. */
const EMAILED_FILES_BYTES = 15 * 1024 * 1024;
/** A picture shown inside the message and smaller than this is a signature logo, not a file the candidate sent. */
const LOGO_BYTES = 30 * 1024;

const ok = (recorded = false): InboundAnswer => ({ status: 200, recorded });
const later: InboundAnswer = { status: 503, recorded: false };

const toHex = (bytes: ArrayBuffer) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");

export async function receiveEmail(event: ReceivedEvent, now: Date = new Date()): Promise<InboundAnswer> {
  const domain = inboundDomain();
  // Receiving is not set up: as before this story (no reply address was ever handed out).
  if (!domain) return ok();
  try {
    return await receive(event, domain, now);
  } catch (error) {
    console.error("inbound_email.failed", errorFields(error));
    return later;
  }
}

async function receive(event: ReceivedEvent, domain: string, now: Date): Promise<InboundAnswer> {
  const seen = await getDb().transaction((tx) => inboundSeenTx(tx, event.emailId));
  if (seen && seen !== "pending" && seen !== "forwarding") {
    // A repeat delivery does nothing twice; a reply whose staff copy failed still owes it.
    if (seen === "reply") return (await sendCopy(event.emailId, now)) ? ok() : later;
    return ok();
  }
  const local = event.recipients.filter((r) => r.endsWith(`@${domain}`)).map((r) => r.slice(0, -(domain.length + 1)));
  if (local.length === 0) return ok();
  // Written down before anything can fail, so an email that never gets through still shows on Needs you.
  if (!seen) await getDb().transaction((tx) => recordInboundTx(tx, event.emailId, "pending", now));
  if (event.from.endsWith(`@${domain}`)) return settle(event, "dropped", now);
  const tokens = local.flatMap((l) => /^r-([a-z2-7]{26})$/.exec(l)?.[1] ?? []);
  const found = await getDb().transaction(async (tx) => {
    for (const token of tokens) {
      const conversation = await conversationTx(tx, token);
      if (conversation) return { token, conversation };
    }
    return null;
  });
  if (found && !found.conversation.archived) return keepReply(event, found.token, found.conversation, now);
  if (found) {
    const { roleId, userId, applicationId } = found.conversation;
    // The shared mailbox as before, unless the role is limited: then only someone who may see it.
    const to = await getDb().transaction(async (tx) =>
      (await standInsTx(tx, roleId)).limited ? staffAddressTx(tx, userId, roleId, applicationId) : (process.env.EMAIL_REPLY_TO?.trim() ?? ""),
    );
    // Never to the candidate's own address, whatever the mailbox or an account is set to.
    const theirs = to.toLowerCase() === found.conversation.candidateEmail?.toLowerCase();
    return to && !theirs ? forward(event, now, to) : settle(event, "not_forwarded", now);
  }
  if (local.some((l) => l === "jobs" || l.startsWith("r-"))) return forward(event, now, process.env.EMAIL_REPLY_TO?.trim() ?? "");
  return settle(event, "dropped", now);
}

async function settle(event: ReceivedEvent, outcome: "dropped" | "not_forwarded", now: Date): Promise<InboundAnswer> {
  await getDb().transaction(async (tx) => {
    await recordInboundTx(tx, event.emailId, outcome, now);
    await recordSystemEvent(tx, COMMS_ACTOR, { action: `inbound_email.${outcome}`, record: { type: "inbound_email", id: null } });
  });
  return ok();
}

/** Files small enough to attach to an outgoing email; how many were left out. */
async function downloadForEmail(attachments: ReceivedAttachment[]): Promise<{ files: EmailAttachment[]; left: number }> {
  const files: EmailAttachment[] = [];
  let room = EMAILED_FILES_BYTES;
  let left = 0;
  for (const [i, a] of attachments.entries()) {
    const bytes = i < DOWNLOADS ? await getInboundMail().download(a, room) : null;
    if (!bytes) {
      left += 1;
      continue;
    }
    room -= bytes.byteLength;
    files.push({ filename: cleanFileName(a.fileName) || "attachment", content: bytes, contentType: a.contentType });
  }
  return { files, left };
}

/** Sends; a refusal is tried once more as `bare` (the same without files). `later` when the service can't take it now. */
async function deliver(message: EmailMessage, bare?: EmailMessage): Promise<"sent" | "refused" | "later"> {
  try {
    await sendEmail(message);
    return "sent";
  } catch (error) {
    console.error("inbound_email.send_failed", errorFields(error));
    if (!(error instanceof EmailRefusedError)) return "later";
    if (!message.attachments || !bare) return "refused";
    return deliver({ ...bare, idempotencyKey: `${message.idempotencyKey}/bare` });
  }
}

async function forward(event: ReceivedEvent, now: Date, to: string): Promise<InboundAnswer> {
  if (!to) return later;
  // Never send anyone their own mail back (a candidate who shares the mailbox's address included).
  if (event.from === to.toLowerCase()) {
    const mail = await getInboundMail().get(event.emailId);
    return settle(event, mail.headers[LOOP_HEADER] || isAutomatic(mail.headers, event.from) ? "dropped" : "not_forwarded", now);
  }
  if (!(await getDb().transaction((tx) => takeForwardSlotTx(tx, event.emailId, now)))) return settle(event, "not_forwarded", now);
  const mail = await getInboundMail().get(event.emailId);
  if (mail.headers[LOOP_HEADER]) return settle(event, "dropped", now);
  const { files, left } = await downloadForEmail(mail.attachments);
  const email = (attachments: EmailAttachment[], leftOut: number) => ({
    ...forwardEmail({
      to,
      from: event.from || "an unknown sender",
      replyTo: event.from || null,
      subject: event.subject,
      body: replyText(mail.text, mail.html),
      left: leftOut,
      attachments,
    }),
    idempotencyKey: `inbound-forward/${event.emailId}`,
  });
  const sent = await deliver(email(files, left), email([], left + files.length));
  if (sent === "later") return later;
  if (sent === "refused") return settle(event, "not_forwarded", now);
  await getDb().transaction(async (tx) => {
    await recordInboundTx(tx, event.emailId, "forwarded", now);
    await recordSystemEvent(tx, COMMS_ACTOR, { action: "inbound_email.forwarded", record: { type: "inbound_email", id: null } });
  });
  return ok();
}

type Kept = { documentId: string; fileName: string; mediaType: DocumentMediaType; sizeBytes: number; sha256: string };

/** Checks each file as an upload is checked and stores the ones that pass. */
async function storeFiles(attachments: ReceivedAttachment[], stored: string[]): Promise<{ kept: Kept[]; files: ReplyFile[] }> {
  const kept: Kept[] = [];
  const files: ReplyFile[] = [];
  let room = REPLY_FILES_BYTES;
  let downloads = 0;
  for (const a of attachments) {
    if (a.inline && a.contentType.startsWith("image/") && a.sizeBytes < LOGO_BYTES) continue;
    const name = cleanFileName(a.fileName).slice(0, 255) || "attachment";
    const refuse = (why: string) => files.push({ fileName: name, sizeBytes: a.sizeBytes, documentId: null, refused: why });
    if (kept.length >= KEPT_FILES) {
      refuse("too many files");
      continue;
    }
    // A file the name already rules out is never fetched.
    const named = acceptsByName(name, a.sizeBytes || 1);
    if (!named.ok) {
      refuse(named.reason === "too_large" ? "too large" : "not a kind of file the dashboard keeps");
      continue;
    }
    if (downloads >= DOWNLOADS) {
      refuse("too many files");
      continue;
    }
    downloads += 1;
    const bytes = await getInboundMail().download(a, Math.min(room, MAX_DOCUMENT_BYTES));
    if (!bytes) {
      refuse("too large");
      continue;
    }
    const check = checkDocumentFile(name, bytes.byteLength, bytes);
    if (!check.ok) {
      refuse(check.reason === "too_large" ? "too large" : "not a kind of file the dashboard keeps");
      continue;
    }
    const documentId = uuidv7();
    stored.push(storageKeyFor(documentId));
    await getFileStore().put(storageKeyFor(documentId), bytes, { contentType: contentTypeFor(check.mediaType), size: bytes.byteLength });
    const sha256 = toHex(await crypto.subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>));
    room -= bytes.byteLength;
    kept.push({ documentId, fileName: check.fileName, mediaType: check.mediaType, sizeBytes: bytes.byteLength, sha256 });
    files.push({ fileName: check.fileName, sizeBytes: bytes.byteLength, documentId });
  }
  return { kept, files };
}

/** Thrown to undo a reply whose candidate changed while its files were read; the next delivery sorts it out. */
class ConversationChanged extends Error {}

async function keepReply(event: ReceivedEvent, token: string, conversation: Conversation, now: Date): Promise<InboundAnswer> {
  if ((await getDb().transaction((tx) => repliesTodayTx(tx, conversation.applicationId, now))) >= REPLIES_PER_APPLICATION_PER_DAY) {
    return settle(event, "not_forwarded", now);
  }
  const mail = await getInboundMail().get(event.emailId);
  if (mail.headers[LOOP_HEADER]) return settle(event, "dropped", now);
  const stored: string[] = [];
  try {
    const { kept, files } = await storeFiles(mail.attachments, stored);
    await getDb().transaction(async (tx: Tx) => {
      const current = await conversationTx(tx, token);
      if (!current || current.archived) throw new ConversationChanged();
      await recordInboundTx(tx, event.emailId, "reply", now);
      // The unique id on the reply settles two deliveries at once: the second fails here and is asked to come again.
      const replyId = await insertReplyTx(tx, {
        applicationId: current.applicationId,
        userId: current.userId,
        providerEmailId: event.emailId,
        fromEmail: event.from,
        subject: event.subject,
        body: replyText(mail.text, mail.html),
        automatic: isAutomatic(mail.headers, event.from),
        files: files.map((f) => ({ ...f, fileName: cleanLine(f.fileName) || "attachment" })),
        receivedAt: now,
      });
      for (const file of kept) {
        await attachDocumentTx(tx, { ...file, applicationId: current.applicationId, storageKey: storageKeyFor(file.documentId), actorUserId: null });
      }
      await recordSystemEvent(tx, COMMS_ACTOR, {
        action: "message.reply_received",
        record: { type: "message_reply", id: replyId },
        details: { applicationId: current.applicationId, roleId: current.roleId, fileCount: kept.length },
      });
    });
  } catch (error) {
    // The commit may have gone through before the connection failed: only delete files no reply holds.
    const committed = await getDb()
      .transaction((tx) => replyByProviderIdTx(tx, event.emailId))
      .then(
        (reply) => reply !== null,
        () => true,
      );
    for (const key of committed ? [] : stored) {
      await getFileStore()
        .delete(key)
        .catch((e) => console.error("inbound_email.orphan_delete_failed", errorFields(e)));
    }
    throw error;
  }
  return (await sendCopy(event.emailId, now)) ? ok(true) : later;
}

/**
 * Where mail about this candidate goes: the writer while they can see them; failing that the hiring lead or an admin.
 * With no writer, or none who qualifies, the shared mailbox, but never for a limited role. "" means nobody.
 */
async function staffAddressTx(tx: Tx, writerId: string | null, roleId: string, applicationId: string): Promise<string> {
  const mailbox = process.env.EMAIL_REPLY_TO?.trim() ?? "";
  const eligible = async (userId: string) => {
    const staff = await activeStaffTx(tx, userId);
    const allowed =
      staff && (await isRecordAllowed(tx, staff, { permission: "candidate.view", action: "application.viewed", record: { type: "application", id: applicationId } }));
    return allowed ? staff.email : null;
  };
  const writer = writerId ? await eligible(writerId) : null;
  if (writer) return writer;
  const { limited, userIds } = await standInsTx(tx, roleId);
  if (!writerId && !limited) return mailbox;
  for (const userId of userIds) {
    const address = await eligible(userId);
    if (address) return address;
  }
  return limited ? "" : mailbox;
}

/** Emails the staff member their copy, once. True when nothing is owed any more. */
async function sendCopy(providerEmailId: string, now: Date): Promise<boolean> {
  const owed = await getDb().transaction(async (tx) => {
    const reply = await replyByProviderIdTx(tx, providerEmailId);
    if (!reply || reply.copySentAt) return null;
    const conversation = await applicationContactTx(tx, reply.applicationId);
    if (!conversation || conversation.archived) return null;
    const ids = reply.files.flatMap((f) => f.documentId ?? []);
    const documents = [];
    for (const id of ids) {
      const [row] = await tx.select({ fileName: document.fileName, mediaType: document.mediaType, sizeBytes: document.sizeBytes, storageKey: document.storageKey, removedAt: document.removedAt }).from(document).where(eq(document.id, id));
      if (row && !row.removedAt) documents.push(row);
    }
    // This reply's place in its day, so later ones don't take away a copy that is still owed.
    const count = await repliesTodayTx(tx, reply.applicationId, reply.receivedAt);
    const address = await staffAddressTx(tx, reply.userId, conversation.roleId, reply.applicationId);
    const theirs = [conversation.candidateEmail?.trim().toLowerCase(), reply.fromEmail].includes(address.toLowerCase());
    return { reply, conversation, to: theirs ? "" : address, documents, overLimit: count > COPIES_PER_APPLICATION_PER_DAY };
  });
  if (!owed) return true;
  const { reply, conversation, to, documents, overLimit } = owed;
  if (to && !overLimit) {
    const attachments: EmailAttachment[] = [];
    let room = EMAILED_FILES_BYTES;
    for (const d of documents) {
      if (d.sizeBytes > room) continue;
      const file = await getFileStore().get(d.storageKey);
      if (!file) continue;
      room -= d.sizeBytes;
      attachments.push({ filename: d.fileName, content: new Uint8Array(await new Response(file.body).arrayBuffer()), contentType: d.mediaType });
    }
    const base = staffBaseUrl();
    const copy = (files: EmailAttachment[]) => ({
      ...replyCopyEmail({
        to,
        candidateName: conversation.candidateName,
        candidateEmail: conversation.candidateEmail,
        roleTitle: conversation.roleTitle,
        subject: reply.subject,
        body: reply.body,
        automatic: reply.automatic,
        profileUrl: base ? `${base}/roles/${conversation.roleId}/applications/${reply.applicationId}` : null,
        notKept: reply.files.filter((f) => !f.documentId).map((f) => f.fileName),
        attachments: files,
      }),
      idempotencyKey: `reply-copy/${reply.id}`,
    });
    const sent = await deliver(copy(attachments), copy([]));
    if (sent === "later") return false;
  }
  await getDb().transaction((tx) => markCopySentTx(tx, reply.id, now));
  return true;
}
