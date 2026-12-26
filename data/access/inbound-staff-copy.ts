// Chooses which staff member hears about a candidate's mail and sends them their copy of a reply.

import { eq } from "drizzle-orm";
import {
  COPIES_PER_APPLICATION_PER_DAY,
  markCopySentTx,
  repliesTodayTx,
  replyByProviderIdTx,
  applicationContactTx,
  activeStaffTx,
  standInsTx,
} from "@/data/comms/inbound";
import { replyCopyEmail } from "@/data/comms/reply-email";
import { staffBaseUrl } from "@/data/core/addresses";
import { document } from "@/data/core/schema";
import { getDb, type Tx } from "@/data/platform/db";
import { type EmailAttachment } from "@/data/platform/email";
import { getFileStore } from "@/data/platform/files";
import { isRecordAllowed } from "./role-limit";
import { EMAILED_FILES_BYTES, deliver } from "./inbound-send";

/**
 * Where mail about this candidate goes: the writer while they can see them; failing that the hiring lead or an admin.
 * With no writer, or none who qualifies, the shared mailbox, but never for a limited role. "" means nobody.
 */
export async function staffAddressTx(tx: Tx, writerId: string | null, roleId: string, applicationId: string): Promise<string> {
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
export async function sendCopy(providerEmailId: string, now: Date): Promise<boolean> {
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
