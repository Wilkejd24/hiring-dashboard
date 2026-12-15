import { Resend } from "resend";
import { v7 as uuidv7 } from "uuid";

/** The email adapter (AD-11). Only `src/platform/` talks to the email service. */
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
};

/** What the email service answered: its id for the email, when it gives one. */
export type EmailSent = { id: string | null };

export type EmailTransport = (message: EmailMessage & { from: string }) => Promise<EmailSent>;

/**
 * The email service answered and refused the message (for example, Resend's
 * test sender refusing an address other than the account owner's). Any other
 * error from `sendEmail` means the service could not be reached. The message
 * names only the error's kind: Resend's own text can hold the address.
 */
export class EmailRefusedError extends Error {
  constructor(readonly providerCode: string) {
    super(`The email service refused the message (${providerCode}).`);
    this.name = "EmailRefusedError";
  }
}

/** Sends through Resend. Needs RESEND_API_KEY and EMAIL_FROM. */
const resendTransport: EmailTransport = async ({ idempotencyKey, replyTo, ...message }) => {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) throw new Error("RESEND_API_KEY is not set");
  const { data, error } = await new Resend(apiKey).emails.send(
    { ...message, ...(replyTo ? { replyTo } : {}) },
    idempotencyKey ? { idempotencyKey } : undefined,
  );
  if (error) throw new EmailRefusedError(/^[a-z_]{1,60}$/.test(error.name) ? error.name : "refused");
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
  await appendFile(file, `${JSON.stringify({ ...message, id, sentAt: new Date().toISOString() })}\n`);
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
