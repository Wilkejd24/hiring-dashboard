// Sends the emails that pass received mail on, and the size limits they share.

import { errorFields } from "@/data/core/log";
import { EmailRefusedError, sendEmail, type EmailMessage } from "@/data/platform/email";

/** Files fetched from one email, kept or not (each is a request the Worker may only make so many of). */
export const DOWNLOADS = 10;

/** Attached to an outgoing email, all files together. */
export const EMAILED_FILES_BYTES = 15 * 1024 * 1024;

/** Sends; a refusal is tried once more as `bare` (the same without files). `later` when the service can't take it now. */
export async function deliver(message: EmailMessage, bare?: EmailMessage): Promise<"sent" | "refused" | "later"> {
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
