import type { EmailAttachment, EmailMessage } from "@/data/platform/email";
import { plainButton, plainEmailHtml, plainParagraph } from "@/data/core/email-html";
import { bodyHtml } from "./email-body";
import { splitReply } from "./reply-split";

/**
 * The two emails the dashboard sends about received mail (Epic 16, story 3): the staff member's copy of a
 * candidate's reply, and a forward of mail it could not put on a profile. Everything from the received mail is
 * escaped plain text; both are marked machine-sent so out-of-office responders leave them alone.
 */

export const LOOP_HEADER = "x-hiring-dashboard";
const MACHINE_HEADERS = { "Auto-Submitted": "auto-generated", "X-Hiring-Dashboard": "1" };

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const oneLine = (s: string) => s.replace(/[\r\n\t]+/g, " ").trim();

export const ANSWER_NOTE = "If you reply from your own email instead, your answer goes straight to the candidate and isn't saved on their profile.";

const FOLDED_NOTE = "The full email, with what was below this, is on the candidate's profile.";

export function replyCopyEmail(input: {
  to: string;
  candidateName: string;
  candidateEmail: string | null;
  roleTitle: string;
  subject: string;
  body: string;
  automatic: boolean;
  profileUrl: string | null;
  notKept: string[];
  attachments: EmailAttachment[];
}): EmailMessage {
  const heading = `${oneLine(input.candidateName)} ${input.automatic ? "sent an automatic answer" : "replied"} (${oneLine(input.roleTitle)})`;
  const notKept = input.notKept.length > 0 ? `Not kept: ${input.notKept.map(oneLine).join(", ")}. Ask for a PDF, Word file or photo.` : "";
  const { reply, quoted } = splitReply(input.body);
  const text = [
    heading,
    ...(input.profileUrl ? [`Reply in the dashboard: ${input.profileUrl}`] : []),
    ANSWER_NOTE,
    "----",
    reply,
    ...(quoted ? [FOLDED_NOTE] : []),
    ...(notKept ? [notKept] : []),
  ].join("\n\n");
  const paragraph = (s: string) => plainParagraph(escapeHtml(s));
  const html = plainEmailHtml(
    [
      paragraph(heading),
      input.profileUrl ? plainParagraph(plainButton(escapeHtml(input.profileUrl), "Reply in the dashboard")) : "",
      paragraph(ANSWER_NOTE),
      "<hr>",
      bodyHtml(reply),
      quoted ? paragraph(FOLDED_NOTE) : "",
      notKept ? paragraph(notKept) : "",
    ].join("\n  "),
  );
  return {
    to: input.to,
    subject: oneLine(`Reply from ${input.candidateName}: ${input.subject}`).slice(0, 200),
    text,
    html,
    headers: MACHINE_HEADERS,
    ...(input.candidateEmail ? { replyTo: input.candidateEmail } : {}),
    ...(input.attachments.length ? { attachments: input.attachments } : {}),
  };
}

export function forwardEmail(input: {
  to: string;
  from: string;
  replyTo: string | null;
  subject: string;
  body: string;
  left: number;
  attachments: EmailAttachment[];
}): EmailMessage {
  const note = [
    `Sent to the hiring dashboard's address by ${oneLine(input.from)}. It isn't saved on any profile.`,
    input.left > 0 ? `${input.left} attached ${input.left === 1 ? "file was" : "files were"} too large to forward. The email service keeps the original for 30 days.` : "",
  ]
    .filter(Boolean)
    .join(" ");
  return {
    to: input.to,
    subject: `Fwd: ${oneLine(input.subject) || "(no subject)"}`.slice(0, 200),
    text: `${note}\n\n----\n\n${input.body}`,
    html: plainEmailHtml(`${plainParagraph(escapeHtml(note))}\n  ${bodyHtml(input.body)}`),
    headers: MACHINE_HEADERS,
    ...(input.replyTo ? { replyTo: input.replyTo } : {}),
    ...(input.attachments.length ? { attachments: input.attachments } : {}),
  };
}
