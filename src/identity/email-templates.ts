import { plainEmailHtml, plainParagraph } from "@/src/core/email-html";
import type { EmailMessage } from "@/src/platform/email";

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function signInLinkEmail(to: string, url: string): EmailMessage {
  const subject = "Your sign-in link for the hiring dashboard";
  const text = [
    "Use this link to sign in to the Christ Community Church hiring dashboard:",
    "",
    url,
    "",
    "The link works once and expires in 15 minutes. You can open it on any device.",
    "If you did not ask for it, you can ignore this email.",
  ].join("\n");
  const href = escapeHtml(url);
  const html = plainEmailHtml(
    [
      plainParagraph("Use this button to sign in to the Christ Community Church hiring dashboard."),
      plainParagraph(`<a href="${href}">Sign in</a>`),
      plainParagraph("The link works once and expires in 15 minutes. You can open it on any device."),
      plainParagraph("If you did not ask for it, you can ignore this email."),
    ].join("\n  "),
  );
  return { to, subject, text, html };
}
