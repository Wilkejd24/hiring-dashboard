import { plainButton, plainEmailHtml, plainParagraph } from "@/src/core/email-html";
import type { EmailMessage } from "@/src/platform/email";

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function signInLinkEmail(to: string, url: string): EmailMessage {
  const subject = "Your sign-in link for the staff portal";
  const text = [
    "Use this link to sign in to the Christ Community Church staff portal:",
    "",
    url,
    "",
    "The link works once and expires in 15 minutes. You can open it on any device.",
    "If you did not ask for it, you can ignore this email.",
  ].join("\n");
  const href = escapeHtml(url);
  const html = plainEmailHtml(
    [
      plainParagraph("Use this link to sign in to the Christ Community Church staff portal."),
      plainParagraph(`<a href="${href}">Sign in</a>`),
      plainParagraph("The link works once and expires in 15 minutes. You can open it on any device."),
      plainParagraph("If you did not ask for it, you can ignore this email."),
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
