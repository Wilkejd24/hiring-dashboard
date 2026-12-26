// The emails the app sent during a browser spec, read from the file the fake transport writes.
import { readFile } from "node:fs/promises";
import { E2E_EMAIL_FILE } from "../../playwright.config";

export type Captured = {
  to: string;
  subject: string;
  text: string;
  html: string;
  replyTo?: string;
  idempotencyKey?: string;
  attachments?: { filename: string; contentType: string; content: string }[];
};

export async function allEmails(): Promise<Captured[]> {
  try {
    return (await readFile(E2E_EMAIL_FILE, "utf8"))
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l) as Captured);
  } catch {
    return [];
  }
}

export const emailsTo = async (address: string) => (await allEmails()).filter((m) => m.to === address);
