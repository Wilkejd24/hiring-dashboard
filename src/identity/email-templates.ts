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
  const html = `<!doctype html>
<html><body style="margin:0;padding:24px;background:#F7F2EB;color:#302F2E;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;">
  <p style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;font-size:13px;font-weight:600;color:#5F483D;margin:0 0 16px;">Hiring dashboard</p>
  <p style="font-size:16px;margin:0 0 24px;">Use this button to sign in to the Christ Community Church hiring dashboard.</p>
  <p style="margin:0 0 24px;"><a href="${href}" style="display:inline-block;background:#BF6F42;color:#ffffff;font-weight:700;font-size:16px;padding:12px 20px;border-radius:6px;text-decoration:none;">Sign in</a></p>
  <p style="font-size:14px;margin:0 0 8px;">The link works once and expires in 15 minutes. You can open it on any device.</p>
  <p style="font-size:14px;margin:0;">If you did not ask for it, you can ignore this email.</p>
</body></html>`;
  return { to, subject, text, html };
}
