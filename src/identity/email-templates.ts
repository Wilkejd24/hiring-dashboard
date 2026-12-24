import { plainButton, plainEmailHtml, plainParagraph } from "@/src/core/email-html";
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

export type WelcomeEmail = {
  to: string;
  firstName: string;
  /** Who added them. */
  addedBy: string;
  /** The staff address, no trailing slash. */
  portalUrl: string;
  /** What they can open today, a few words each. */
  areas: string[];
};

/** Story 19.24: what the portal is and how to sign in. It never signs anyone in: no link token or code. */
export function welcomeEmail({ to, firstName, addedBy, portalUrl, areas }: WelcomeEmail): EmailMessage {
  const subject = "Welcome to the Christ Community Church staff portal";
  const greeting = `Hi ${firstName},`;
  const intro = `${addedBy} added you to our staff portal. It's one place for the things we use at work.`;
  const open = "Here is what you can open today:";
  const steps = [`Open ${portalUrl}`, `Type this email address: ${to}`, "The portal emails you a way to sign in. Open that email and sign in. There is no password to remember."];
  const after = "After you sign in, “Getting started” on Home shows you around, and how to put the portal on your phone.";
  const ignore = "If you weren't expecting this, you can ignore it.";
  const signIn = `${portalUrl}/sign-in`;
  const text = [
    greeting,
    "",
    intro,
    ...(areas.length ? ["", open, ...areas.map((a) => `- ${a}`)] : []),
    "",
    "How to sign in",
    ...steps.map((s, i) => `${i + 1}. ${s}`),
    "",
    `Open the staff portal: ${signIn}`,
    "",
    after,
    "",
    ignore,
  ].join("\n");
  const list = (tag: "ul" | "ol", items: string[]) => `<${tag} style="margin:0 0 16px;padding-left:24px;">${items.map((i) => `<li>${escapeHtml(i)}</li>`).join("")}</${tag}>`;
  const paragraph = (s: string) => plainParagraph(escapeHtml(s));
  const html = plainEmailHtml(
    [
      paragraph(greeting),
      paragraph(intro),
      ...(areas.length ? [paragraph(open), list("ul", areas)] : []),
      plainParagraph("<strong>How to sign in</strong>"),
      list("ol", steps),
      plainParagraph(plainButton(escapeHtml(signIn), "Open the staff portal")),
      paragraph(after),
      paragraph(ignore),
    ].join("\n  "),
  );
  return { to, subject, text, html };
}
