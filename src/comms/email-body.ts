import type { EmailMessage } from "@/src/platform/email";

/**
 * E05-REQ-17, AD-27: a message as plain text (the body exactly) and as HTML in
 * the church's brand. The HTML escapes the body, so no markup or link typed
 * in it is interpreted; blank lines start paragraphs and single line breaks
 * become `<br>`. Same inline-styled frame and sans type as the sign-in email.
 */

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif";

/** The body's paragraphs as escaped HTML. */
export function bodyHtml(body: string): string {
  return body
    .replace(/\r\n?/g, "\n")
    .split(/\n(?:[ \t]*\n)+/)
    .map((p) => p.replace(/^\n+|\n+$/g, ""))
    .filter((p) => p.trim() !== "")
    .map((p) => `<p style="font-size:16px;line-height:1.5;margin:0 0 16px;">${escapeHtml(p).replace(/\n/g, "<br>")}</p>`)
    .join("\n  ");
}

export function messageEmail(to: string, subject: string, body: string, replyTo?: string | null): EmailMessage {
  const html = `<!doctype html>
<html><body style="margin:0;padding:24px;background:#F7F2EB;color:#302F2E;font-family:${SANS};">
  <div style="max-width:600px;background:#ffffff;border:1px solid #EBE0C9;border-radius:8px;padding:24px;">
  <p style="font-family:${SANS};font-size:13px;font-weight:600;color:#5F483D;margin:0 0 16px;">Christ Community Church</p>
  ${bodyHtml(body)}
  </div>
</body></html>`;
  return { to, subject, text: body, html, ...(replyTo ? { replyTo } : {}) };
}
