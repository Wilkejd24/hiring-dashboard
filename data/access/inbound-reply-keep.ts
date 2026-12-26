// Keeps a candidate's reply and its files on their profile.

import { v7 as uuidv7 } from "uuid";
import {
  conversationTx,
  insertReplyTx,
  recordInboundTx,
  repliesTodayTx,
  REPLIES_PER_APPLICATION_PER_DAY,
  replyByProviderIdTx,
  type Conversation,
} from "@/data/comms/inbound";
import { cleanLine, isAutomatic, replyText, type ReceivedEvent } from "@/data/comms/inbound-parse";
import type { ReplyFile } from "@/data/comms/model";
import { LOOP_HEADER } from "@/data/comms/reply-email";
import { acceptsByName, checkDocumentFile, cleanFileName, contentTypeFor, MAX_DOCUMENT_BYTES, type DocumentMediaType } from "@/data/core/document-types";
import { errorFields } from "@/data/core/log";
import { attachDocumentTx, storageKeyFor } from "@/data/hiring/documents";
import { getDb, type Tx } from "@/data/platform/db";
import { getFileStore } from "@/data/platform/files";
import { getInboundMail, type ReceivedAttachment } from "@/data/platform/inbound-email";
import { COMMS_ACTOR, recordSystemEvent } from "./index";
import { DOWNLOADS } from "./inbound-send";
import { type InboundAnswer, settle, ok, later } from "./inbound-settle";
import { sendCopy } from "./inbound-staff-copy";

const KEPT_FILES = 5;

const REPLY_FILES_BYTES = 25 * 1024 * 1024;

/** A picture shown inside the message and smaller than this is a signature logo, not a file the candidate sent. */
const LOGO_BYTES = 30 * 1024;

const toHex = (bytes: ArrayBuffer) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");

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

export async function keepReply(event: ReceivedEvent, token: string, conversation: Conversation, now: Date): Promise<InboundAnswer> {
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
