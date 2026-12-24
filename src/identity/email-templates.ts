import { plainEmailHtml, plainParagraph } from "@/src/core/email-html";
import type { EmailMessage } from "@/src/platform/email";

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/**
 * Story 19.21: the code first, then the link. The code is in the subject too, so a phone's notification shows it, and it
 * is written without a space, so copying it or the phone's own offer to fill it in works.
 */
export function signInEmail(to: string, code: string, url: string): EmailMessage {
  const subject = `${code} is your staff portal code`;
  const intro = "Your code to sign in to the Christ Community Church staff portal:";
  const where = "Type it on the page where you asked for it.";
  const orLink = "Or use this link, on any device:";
  const terms = "The code and the link are one sign-in: it works once and lasts 15 minutes.";
  const never = "Nobody from the church will ever ask you for this code.";
  const ignore = "If you did not ask for it, you can ignore this email.";
  const text = [intro, "", code, "", where, "", orLink, url, "", terms, never, ignore].join("\n");
  const html = plainEmailHtml(
    [
      plainParagraph(intro),
      `<p style="margin:0 0 16px;font-size:32px;line-height:1.2;font-weight:700;">${escapeHtml(code)}</p>`,
      plainParagraph(where),
      plainParagraph(`Or use this link, on any device: <a href="${escapeHtml(url)}">Sign in</a>`),
      plainParagraph(`${terms} ${never}`),
      plainParagraph(ignore),
    ].join("\n  "),
  );
  return { to, subject, text, html };
}
