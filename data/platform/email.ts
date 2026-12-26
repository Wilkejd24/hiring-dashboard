import { v7 as uuidv7 } from "uuid";

/** The email adapter (AD-11). Only `data/platform/` talks to the email service. */

/**
 * A file sent with a message: text (an interview's `invite.ics`), bytes (a file attached to a message), or base64
 * made by the caller, in pieces that follow each other (story 21.11: a large PDF, which is never copied into one text). Sending empties the list.
 */
export type EmailAttachment = { filename: string; contentType: string } & ({ content: string | Uint8Array } | { base64: string[] });

export type EmailMessage = {
  to: string;
  cc?: string[];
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
  /** Gives up waiting for the service after this long. The email may still have gone: try again with the same key. */
  timeoutMs?: number;
};

/** A message that may go to several people at once, who see each other (story 21.11: a report). */
export type OutgoingEmail = Omit<EmailMessage, "to"> & { to: string | string[] };

/** What the email service answered: its id for the email, when it gives one. */
export type EmailSent = { id: string | null };

export type EmailTransport = (message: OutgoingEmail & { from: string }) => Promise<EmailSent>;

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

/**
 * The idempotency key was used before with other contents, so an email under this key has already been taken and this
 * one was not sent.
 */
export class EmailKeyUsedError extends Error {
  constructor() {
    super("The email service already has a different message under this key.");
    this.name = "EmailKeyUsedError";
  }
}

const contentOf = (a: EmailAttachment) => ("base64" in a ? a.base64.join("") : typeof a.content === "string" ? Buffer.from(a.content, "utf8") : Buffer.from(a.content));

/**
 * A message with a large file, as the bytes Resend's API takes. The SDK would write the file into one text, that text
 * into the message's, and that into bytes: up to seven times its size at once, on a Worker with 128 MB. Here it is
 * written once, straight into the bytes that are sent.
 */
function largeMessage({ replyTo, attachments = [], ...message }: Omit<OutgoingEmail, "idempotencyKey" | "timeoutMs"> & { from: string }): Uint8Array<ArrayBuffer> {
  const parts = [`${JSON.stringify({ ...message, ...(replyTo ? { reply_to: replyTo } : {}) }).slice(0, -1)},"attachments":[`];
  attachments.forEach((a, i) => {
    parts.push(`${i ? "," : ""}${JSON.stringify({ filename: a.filename, content_type: a.contentType }).slice(0, -1)},"content":"`);
    parts.push(...("base64" in a ? a.base64 : [contentOf(a).toString("base64")]), '"}');
  });
  parts.push("]}");
  const bytes = new Uint8Array(parts.reduce((n, part) => n + Buffer.byteLength(part), 0));
  const into = Buffer.from(bytes.buffer);
  let at = 0;
  // Each piece is let go once it is written: the caller's list is emptied too, so the file is not kept twice while it is sent.
  for (const a of attachments) if ("base64" in a) a.base64.length = 0;
  for (let i = 0; i < parts.length; i++) {
    at += into.write(parts[i]!, at);
    parts[i] = "";
  }
  return bytes;
}

/** Sends through Resend. Needs RESEND_API_KEY and EMAIL_FROM. */
const resendTransport: EmailTransport = async ({ idempotencyKey, replyTo, attachments, timeoutMs, ...message }) => {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) throw new Error("RESEND_API_KEY is not set");
  // Loaded when an email is sent: the auth code imports this module, so every signed-in page loaded the SDK.
  const { Resend } = await import("resend");
  const resend = new Resend(apiKey);
  const options = idempotencyKey || timeoutMs ? { ...(idempotencyKey ? { idempotencyKey } : {}), ...(timeoutMs ? { signal: AbortSignal.timeout(timeoutMs) } : {}) } : undefined;
  const { data, error } = attachments?.some((a) => "base64" in a)
    ? await resend.post<{ id: string }>("/emails", undefined, { ...options, body: largeMessage({ ...message, replyTo, attachments }) } as typeof options)
    : await resend.emails.send(
        {
          ...message,
          ...(replyTo ? { replyTo } : {}),
          ...(attachments?.length ? { attachments: attachments.map((a) => ({ filename: a.filename, content: contentOf(a), contentType: a.contentType })) } : {}),
        },
        options,
      );
  if (error) {
    const code = /^[a-z_]{1,60}$/.test(error.name) ? error.name : "refused";
    // A 4xx answer refuses this message; 409 (idempotency conflict), 429 (rate
    // limit), 5xx and no status (the SDK's own network `application_error`)
    // mean the service could not take it now: unreachable, worth trying again.
    const status = error.statusCode;
    if (status === 409 && code === "invalid_idempotent_request") throw new EmailKeyUsedError();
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
  const attachments = message.attachments?.map((a) => ("base64" in a ? { filename: a.filename, contentType: a.contentType, content: a.base64.join(""), encoding: "base64" } : typeof a.content === "string" ? a : { ...a, content: Buffer.from(a.content).toString("base64"), encoding: "base64" }));
  await appendFile(file, `${JSON.stringify({ ...message, ...(attachments ? { attachments } : {}), id, sentAt: new Date().toISOString() })}\n`);
  return { id };
};

export function captureFile(): string {
  return process.env.EMAIL_CAPTURE_FILE ?? ".data/emails.jsonl";
}

function transport(): EmailTransport {
  return process.env.EMAIL_TRANSPORT === "capture" ? captureTransport : resendTransport;
}

export const sendEmail = (message: EmailMessage): Promise<EmailSent> => sendToSeveral(message);

export async function sendToSeveral(message: OutgoingEmail): Promise<EmailSent> {
  const from = process.env.EMAIL_FROM ?? "Hiring dashboard <onboarding@resend.dev>";
  return transport()({ ...message, from });
}
