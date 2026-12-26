// The emails staff get about an interview: a time asked for, booked, changed or cancelled.

import { plainButton, plainEmailHtml, plainParagraph } from "@/data/core/email-html";
import { formatChurchWhen } from "@/data/hiring/slots";
import { oneLine, type InterviewFacts, placeLine } from "./event-words";

export type RequestEmailInput = {
  candidateName: string;
  roleTitle: string;
  typeName: string | null;
  title: string;
  lengthMinutes: number;
  startsAt: Date;
  backupStartsAt?: Date | null;
  /** The one-click Confirm link (a signed token), or null when no app secret is set. */
  confirmUrl: string | null;
  profileUrl: string | null;
  /**
   * Story 15.3: set when there are two or more interviewers. `answer`: this one of them is asked, with a
   * "Doesn't work" button; false: the scheduler, who is not on it, is only told. `backupRound`: the first choice didn't work.
   */
  group?: { answer: boolean; declineUrl: string | null; backupRound: boolean };
};

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/**
 * The staff email "<Name> requested <time> for <role>" with a Confirm button and an "Offer other times"
 * link. Only the candidate's name, the role, the type, the length and the time (no address, no note).
 */
export function requestedTimeEmail(i: RequestEmailInput): { subject: string; text: string; html: string } {
  const when = formatChurchWhen(i.startsAt);
  const kind = i.typeName ?? i.title;
  const backup = i.backupStartsAt ? `Backup choice: ${formatChurchWhen(i.backupStartsAt)}. To book the backup instead, use their profile.` : null;
  const group = i.group;
  const round = group?.backupRound ?? false;
  const asked = round ? `The first choice didn't work, so this is ${i.candidateName}'s backup: ${when}` : `${i.candidateName} asked for ${when}`;
  const next = !group
    ? "Nothing is booked yet. Check your calendars, then confirm."
    : group.answer
      ? "Can you make it? It books when every interviewer has confirmed."
      : "It books when every interviewer has confirmed.";
  const subject = oneLine(
    round ? `Backup time ${when}: ${i.candidateName} for ${i.roleTitle}` : group?.answer ? `Can you make ${when}? ${i.candidateName} for ${i.roleTitle}` : `${i.candidateName} requested ${when} for ${i.roleTitle}`,
  );
  const declineUrl = group?.declineUrl ?? null;
  const profileLabel = group?.answer ? "See who has answered" : "Offer other times";
  const text = [
    `${asked} (${kind}, ${i.lengthMinutes} minutes) for ${i.roleTitle}.`,
    ...(backup ? [group ? `Backup choice: ${formatChurchWhen(i.backupStartsAt!)}, asked about only if the first doesn't work.` : backup] : []),
    "",
    next,
    ...(i.confirmUrl ? ["", `Confirm: ${i.confirmUrl}`] : []),
    ...(declineUrl ? ["", `Doesn't work: ${declineUrl}`] : []),
    ...(i.profileUrl ? ["", `${profileLabel}: ${i.profileUrl}`] : []),
  ].join("\n");
  const buttons = [
    i.confirmUrl ? plainButton(escapeHtml(i.confirmUrl), "Confirm") : "",
    declineUrl ? plainButton(escapeHtml(declineUrl), "Doesn&#39;t work") : "",
  ].filter(Boolean);
  // Each in its own paragraph, so a thumb can't hit the wrong one.
  const button = buttons.map((b) => plainParagraph(b)).join("\n  ");
  const other = i.profileUrl ? plainParagraph(`<a href="${escapeHtml(i.profileUrl)}">${profileLabel}</a>`) : "";
  const opening = `${escapeHtml(asked).replace(escapeHtml(when), `<b>${escapeHtml(when)}</b>`)} (${escapeHtml(kind)}, ${i.lengthMinutes} minutes) for ${escapeHtml(i.roleTitle)}.`;
  const html = plainEmailHtml(
    [
      plainParagraph(opening),
      plainParagraph(escapeHtml(next)),
      backup ? plainParagraph(escapeHtml(group ? `Backup choice: ${formatChurchWhen(i.backupStartsAt!)}, asked about only if the first doesn't work.` : backup)) : "",
      button,
      other,
    ].join("\n  "),
  );
  return { subject, text, html };
}

export type StaffEmailInput = InterviewFacts & {
  schedulerName: string;
  profileUrl: string | null;
};

/** E14-REQ-16: the `.ics` email to a staff interviewer. */
export function staffInterviewEmail(i: StaffEmailInput): { subject: string; body: string } {
  const lines = [
    `${i.schedulerName} scheduled an interview.`,
    "",
    `Candidate: ${i.candidateName}`,
    `Role: ${i.roleTitle}`,
    ...(i.typeName ? [`Interview: ${i.typeName}, ${i.lengthMinutes} minutes`] : []),
    `When: ${formatChurchWhen(i.startsAt)} (${i.lengthMinutes} minutes)`,
    `Where: ${placeLine(i)}`,
  ];
  if (i.note) lines.push("", `Note to the candidate: ${i.note}`);
  if (i.profileUrl) lines.push("", `Candidate profile: ${i.profileUrl}`);
  lines.push("", "A calendar invite is attached. Open it to add the interview to your calendar.");
  return { subject: oneLine(`Interview: ${i.candidateName} for ${i.roleTitle}`), body: lines.join("\n") };
}

/** E14-REQ-20: the `.ics` email to a staff interviewer whose interview changed (a fresh REQUEST with the new SEQUENCE). */
export function staffChangedEmail(i: StaffEmailInput): { subject: string; body: string } {
  const lines = [
    `${i.schedulerName} changed an interview.`,
    "",
    `Candidate: ${i.candidateName}`,
    `Role: ${i.roleTitle}`,
    `When: ${formatChurchWhen(i.startsAt)} (${i.lengthMinutes} minutes)`,
    `Where: ${placeLine(i)}`,
  ];
  if (i.note) lines.push("", `Note to the candidate: ${i.note}`);
  if (i.profileUrl) lines.push("", `Candidate profile: ${i.profileUrl}`);
  lines.push("", "An updated calendar invite is attached. Open it to update your calendar.");
  return { subject: oneLine(`Interview changed: ${i.candidateName} for ${i.roleTitle}`), body: lines.join("\n") };
}

/** E14-REQ-20, 21: the `.ics` email that takes an interview off a staff interviewer's calendar (removed, or cancelled). */
export function staffCancelledEmail(i: { schedulerName: string; candidateName: string; roleTitle: string; startsAt: Date; removedOnly: boolean }): { subject: string; body: string } {
  const lines = [
    i.removedOnly ? `${i.schedulerName} took you off an interview.` : `${i.schedulerName} cancelled an interview.`,
    "",
    `Candidate: ${i.candidateName}`,
    `Role: ${i.roleTitle}`,
    `When: ${formatChurchWhen(i.startsAt)}`,
    "",
    "A calendar file is attached. Open it to remove the interview from your calendar.",
  ];
  return { subject: oneLine(`${i.removedOnly ? "Removed from" : "Cancelled"}: interview with ${i.candidateName} for ${i.roleTitle}`), body: lines.join("\n") };
}
