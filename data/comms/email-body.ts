import { plainEmailHtml, plainParagraph } from "@/data/core/email-html";
import type { EmailMessage } from "@/data/platform/email";

/**
 * E05-REQ-17, AD-27: a message as plain text (the body exactly) and as HTML that
 * looks like an ordinary email. The HTML escapes the body, so no markup or link typed
 * in it is interpreted; blank lines start paragraphs and single line breaks
 * become `<br>`. Same frame as the sign-in email (`@/data/core/email-html`).
 */

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** The body's paragraphs as escaped HTML. */
export function bodyHtml(body: string): string {
  return body
    .replace(/\r\n?/g, "\n")
    .split(/\n(?:[ \t]*\n)+/)
    .map((p) => p.replace(/^\n+|\n+$/g, ""))
    .filter((p) => p.trim() !== "")
    .map((p) => plainParagraph(escapeHtml(p).replace(/\n/g, "<br>")))
    .join("\n  ");
}

export function messageEmail(to: string, subject: string, body: string, replyTo?: string | null): EmailMessage {
  const html = plainEmailHtml(bodyHtml(body));
  return { to, subject, text: body, html, ...(replyTo ? { replyTo } : {}) };
}
