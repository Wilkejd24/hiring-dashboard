// Forwards mail that matches no conversation to the normal mailbox.

import { recordInboundTx, takeForwardSlotTx } from "@/data/comms/inbound";
import { isAutomatic, replyText, type ReceivedEvent } from "@/data/comms/inbound-parse";
import { forwardEmail, LOOP_HEADER } from "@/data/comms/reply-email";
import { cleanFileName } from "@/data/core/document-types";
import { getDb } from "@/data/platform/db";
import { type EmailAttachment } from "@/data/platform/email";
import { getInboundMail, type ReceivedAttachment } from "@/data/platform/inbound-email";
import { COMMS_ACTOR, recordSystemEvent } from "./index";
import { EMAILED_FILES_BYTES, DOWNLOADS, deliver } from "./inbound-send";
import { type InboundAnswer, later, settle, ok } from "./inbound-settle";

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

export async function forward(event: ReceivedEvent, now: Date, to: string): Promise<InboundAnswer> {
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
