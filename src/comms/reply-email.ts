import type { EmailAttachment, EmailMessage } from "@/src/platform/email";
import { bodyHtml } from "./email-body";

/**
 * The two emails the dashboard sends about received mail (Epic 16, story 3): the staff member's copy of a
 * candidate's reply, and a forward of mail it could not put on a profile. Everything from the received mail is
 * escaped plain text; both are marked machine-sent so out-of-office responders leave them alone.
 */

export const LOOP_HEADER = "x-hiring-dashboard";
const MACHINE_HEADERS = { "Auto-Submitted": "auto-generated", "X-Hiring-Dashboard": "1" };

const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif";
const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const oneLine = (s: string) => s.replace(/[\r\n\t]+/g, " ").trim();

const frame = (inner: string) => `<!doctype html>
<html><body style="margin:0;padding:24px;background:#F7F2EB;color:#302F2E;font-family:${SANS};">
  <div style="max-width:600px;background:#ffffff;border:1px solid #EBE0C9;border-radius:8px;padding:24px;">
  ${inner}
  </div>
</body></html>`;

export const ANSWER_NOTE = "If you reply from your own email instead, your answer goes straight to the candidate and isn't saved on their profile.";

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
  const text = [
    heading,
    ...(input.profileUrl ? [`Reply in the dashboard: ${input.profileUrl}`] : []),
    ANSWER_NOTE,
    "----",
    input.body,
    ...(notKept ? [notKept] : []),
  ].join("\n\n");
  const button = input.profileUrl
    ? `<p style="margin:0 0 12px;"><a href="${escapeHtml(input.profileUrl)}" style="display:inline-block;background:#5F483D;color:#ffffff;text-decoration:none;font-size:16px;font-weight:600;padding:12px 20px;border-radius:6px;">Reply in the dashboard</a></p>`
    : "";
  const small = (s: string) => `<p style="font-size:13px;line-height:1.5;margin:0 0 16px;color:#5F483D;">${escapeHtml(s)}</p>`;
  const html = frame(
    [
      `<p style="font-size:16px;font-weight:600;margin:0 0 16px;">${escapeHtml(heading)}</p>`,
      button,
      small(ANSWER_NOTE),
      `<hr style="border:0;border-top:1px solid #EBE0C9;margin:16px 0;">`,
      bodyHtml(input.body),
      notKept ? small(notKept) : "",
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
    html: frame(`<p style="font-size:13px;margin:0 0 16px;color:#5F483D;">${escapeHtml(note)}</p>\n  ${bodyHtml(input.body)}`),
    headers: MACHINE_HEADERS,
    ...(input.replyTo ? { replyTo: input.replyTo } : {}),
    ...(input.attachments.length ? { attachments: input.attachments } : {}),
  };
}
