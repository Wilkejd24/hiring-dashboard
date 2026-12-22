import { v7 as uuidv7 } from "uuid";

/** The email adapter (AD-11). Only `src/platform/` talks to the email service. */

/** A file sent with a message: text (an interview's `invite.ics`) or bytes (a file attached to a message). */
export type EmailAttachment = { filename: string; content: string | Uint8Array; contentType: string };

export type EmailMessage = {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** Where replies go (E05: the sending staff member's address). */
  replyTo?: string;
  /**
   * Sent to Resend as its idempotency key (E05 AD-25: the message id), so a
   * retry after a lost answer does not deliver twice within 24 hours.
   */
  idempotencyKey?: string;
  attachments?: EmailAttachment[];
  /** Extra mail headers (Epic 16: marks copies and forwards as machine-sent, against mail loops). */
  headers?: Record<string, string>;
};

/** What the email service answered: its id for the email, when it gives one. */
export type EmailSent = { id: string | null };

export type EmailTransport = (message: EmailMessage & { from: string }) => Promise<EmailSent>;

/**
 * The email service answered and refused the message with a 4xx (other than
 * 409 and 429), for example Resend's test sender refusing an address other
 * than the account owner's. Any other error from `sendEmail` means the
 * service could not be reached or could not take the message now. The message
 * names only the error's kind: Resend's own text can hold the address.
 */
export class EmailRefusedError extends Error {
  constructor(readonly providerCode: string) {
    super(`The email service refused the message (${providerCode}).`);
    this.name = "EmailRefusedError";
  }
}

/** Sends through Resend. Needs RESEND_API_KEY and EMAIL_FROM. */
const resendTransport: EmailTransport = async ({ idempotencyKey, replyTo, attachments, ...message }) => {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) throw new Error("RESEND_API_KEY is not set");
  // Loaded when an email is sent: the auth code imports this module, so every signed-in page loaded the SDK.
  const { Resend } = await import("resend");
  const { data, error } = await new Resend(apiKey).emails.send(
    {
      ...message,
      ...(replyTo ? { replyTo } : {}),
      ...(attachments?.length ? { attachments: attachments.map((a) => ({ filename: a.filename, content: typeof a.content === "string" ? Buffer.from(a.content, "utf8") : Buffer.from(a.content), contentType: a.contentType })) } : {}),
    },
    idempotencyKey ? { idempotencyKey } : undefined,
  );
  if (error) {
    const code = /^[a-z_]{1,60}$/.test(error.name) ? error.name : "refused";
    // A 4xx answer refuses this message; 409 (idempotency conflict), 429 (rate
    // limit), 5xx and no status (the SDK's own network `application_error`)
    // mean the service could not take it now: unreachable, worth trying again.
    const status = error.statusCode;
    if (status !== null && status >= 400 && status < 500 && status !== 409 && status !== 429) throw new EmailRefusedError(code);
    throw new Error(`The email service did not take the message (${code}).`);
  }
  return { id: data?.id ?? null };
};

/**
 * Appends each message as one JSON line to EMAIL_CAPTURE_FILE, for local runs
 * and tests. Never set EMAIL_TRANSPORT=capture on a deployed environment.
 */
const captureTransport: EmailTransport = async (message) => {
  const { appendFile, mkdir } = await import("node:fs/promises");
  const { dirname } = await import("node:path");
  const file = captureFile();
  const id = `capture-${uuidv7()}`;
  await mkdir(dirname(file), { recursive: true });
  // A file's bytes are written as base64 (marked), so the capture stays readable JSON.
  const attachments = message.attachments?.map((a) => (typeof a.content === "string" ? a : { ...a, content: Buffer.from(a.content).toString("base64"), encoding: "base64" }));
  await appendFile(file, `${JSON.stringify({ ...message, ...(attachments ? { attachments } : {}), id, sentAt: new Date().toISOString() })}\n`);
  return { id };
};

export function captureFile(): string {
  return process.env.EMAIL_CAPTURE_FILE ?? ".data/emails.jsonl";
}

function transport(): EmailTransport {
  return process.env.EMAIL_TRANSPORT === "capture" ? captureTransport : resendTransport;
}

export async function sendEmail(message: EmailMessage): Promise<EmailSent> {
  const from = process.env.EMAIL_FROM ?? "Hiring dashboard <onboarding@resend.dev>";
  return transport()({ ...message, from });
}
