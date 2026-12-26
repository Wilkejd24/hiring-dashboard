import { htmlToText } from "@/data/core/html-text";

/** Reading a received email (Epic 16, story 3). Everything here is untrusted text from outside. Pure. */

export const REPLY_BODY_MAX = 20_000;
/** Read from a received email before anything else looks at it: the HTML stripper slows badly on hostile markup. */
const SOURCE_MAX = 100_000;
const MAX_RECIPIENTS = 50;

export type ReceivedEvent = {
  emailId: string;
  /** The sender's address, lower-cased; "" when the header holds none. */
  from: string;
  /** Every recipient address the service reports, lower-cased. */
  recipients: string[];
  subject: string;
};

/** The address in "Name <a@b.org>" or "a@b.org", lower-cased; "" when there is none. */
export function addressOfHeader(value: unknown): string {
  if (typeof value !== "string" || value.length > 1000) return "";
  const angled = value.match(/<([^<>]*)>\s*$/);
  const address = (angled ? angled[1] : value).trim().toLowerCase();
  return /^[^\s@<>",;:]{1,64}@[a-z0-9.-]{1,200}$/.test(address) ? address : "";
}

/** The `email.received` event, or null for any other body. */
export function parseReceivedEvent(body: string): ReceivedEvent | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return null;
  }
  const event = parsed as { type?: unknown; data?: Record<string, unknown> | null } | null;
  if (!event || event.type !== "email.received" || !event.data || typeof event.data !== "object") return null;
  const data = event.data;
  const emailId = data.email_id;
  if (typeof emailId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(emailId)) return null;
  const list = (v: unknown) => (Array.isArray(v) ? v.slice(0, MAX_RECIPIENTS) : typeof v === "string" ? [v] : []);
  const recipients = [...list(data.received_for), ...list(data.to), ...list(data.cc), ...list(data.bcc)].map(addressOfHeader).filter(Boolean);
  return { emailId, from: addressOfHeader(data.from), recipients: [...new Set(recipients)], subject: cleanLine(data.subject) };
}

/** Control characters other than line breaks and tabs (NUL included, which the database refuses). */
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g;

export function cleanLine(value: unknown): string {
  return typeof value === "string" ? [...value.replace(CONTROL, "").replace(/[\r\n\t]+/g, " ").trim()].slice(0, 200).join("") : "";
}

/** The message as plain text: the text part, or the visible text of the HTML one. Cut off past the limit. */
export function replyText(text: string, html: string): string {
  const source = text.slice(0, SOURCE_MAX).trim() !== "" ? text.slice(0, SOURCE_MAX) : htmlToText(html.slice(0, SOURCE_MAX));
  const clean = source.replace(/\r\n?/g, "\n").replace(CONTROL, "").replace(/\n{4,}/g, "\n\n\n").trim();
  if (clean === "") return "(No text in this email.)";
  const chars = [...clean];
  return chars.length <= REPLY_BODY_MAX - 100 ? clean : `${chars.slice(0, REPLY_BODY_MAX - 100).join("")}\n\n[Cut off here: the email was longer.]`;
}

/** An out-of-office, a bounce or a list mailing: a machine wrote it, by its own headers. */
export function isAutomatic(headers: Record<string, string>, from: string): boolean {
  const get = (name: string) => (headers[name] ?? "").trim().toLowerCase();
  const submitted = get("auto-submitted");
  if (submitted && submitted !== "no") return true;
  if (get("x-autoreply") || get("x-autorespond") || get("list-id")) return true;
  if (["bulk", "junk", "list", "auto_reply"].includes(get("precedence"))) return true;
  if (get("return-path") === "<>") return true;
  return /^(mailer-daemon|postmaster)@/.test(from);
}
