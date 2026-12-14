import { Resend } from "resend";

/** The email adapter (AD-11). Only `src/platform/` talks to the email service. */
export type EmailMessage = {
  to: string;
  subject: string;
  text: string;
  html: string;
};

export type EmailTransport = (message: EmailMessage & { from: string }) => Promise<void>;

/** Sends through Resend. Needs RESEND_API_KEY and EMAIL_FROM. */
const resendTransport: EmailTransport = async (message) => {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) throw new Error("RESEND_API_KEY is not set");
  const { error } = await new Resend(apiKey).emails.send(message);
  if (error) throw new Error(`Resend refused the message: ${error.name}: ${error.message}`);
};

/**
 * Appends each message as one JSON line to EMAIL_CAPTURE_FILE, for local runs
 * and tests. Never set EMAIL_TRANSPORT=capture on a deployed environment.
 */
const captureTransport: EmailTransport = async (message) => {
  const { appendFile, mkdir } = await import("node:fs/promises");
  const { dirname } = await import("node:path");
  const file = captureFile();
  await mkdir(dirname(file), { recursive: true });
  await appendFile(file, `${JSON.stringify({ ...message, sentAt: new Date().toISOString() })}\n`);
};

export function captureFile(): string {
  return process.env.EMAIL_CAPTURE_FILE ?? ".data/emails.jsonl";
}

function transport(): EmailTransport {
  return process.env.EMAIL_TRANSPORT === "capture" ? captureTransport : resendTransport;
}

export async function sendEmail(message: EmailMessage): Promise<void> {
  const from = process.env.EMAIL_FROM ?? "Hiring dashboard <onboarding@resend.dev>";
  await transport()({ ...message, from });
}
