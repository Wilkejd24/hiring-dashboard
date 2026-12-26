// The frozen copy's second half: the emails for an interview that moved, changed or was cancelled.
// automatic-emails.test.ts reads them through legacy-interview-emails.ts.
import { formatChurchWhen } from "@/data/hiring/slots";
import { oneLine, placeLine, type CandidateEmailInput, type StaffEmailInput } from "./legacy-interview-emails";

// ---------------------------------------------------------------------------
// Story 14.3 (E14-REQ-20, 21): moved, details changed and cancelled

/** "Tuesday, March 9, 2027" from `formatChurchWhen`'s "<day> at <time> <zone>". */
function dayOf(at: Date): string {
  return formatChurchWhen(at).split(" at ")[0];
}

export type CandidateChangeInput = CandidateEmailInput & {
  /** The start and length before the change, shown as "Was:" when the time moved. */
  was: { startsAt: Date; lengthMinutes: number } | null;
};

/**
 * E14-REQ-20: "Your interview has moved" (the start or length changed; "Was:" on its own line above the new time) or
 * "Your interview details changed" (the place, the interviewers, or a note the sender chose to share).
 */
export function candidateChangedEmail(i: CandidateChangeInput): { subject: string; body: string } {
  const lines = [`Hello ${i.firstName},`, ""];
  if (i.was) {
    lines.push(`Your interview for ${i.roleTitle} has moved.`, "", `Was: ${formatChurchWhen(i.was.startsAt)} (${i.was.lengthMinutes} minutes)`);
    lines.push(`Now: ${formatChurchWhen(i.startsAt)} (${i.lengthMinutes} minutes)`);
  } else {
    lines.push(`The details of your interview for ${i.roleTitle} changed.`, "", `When: ${formatChurchWhen(i.startsAt)} (${i.lengthMinutes} minutes)`);
  }
  lines.push(`Where: ${placeLine(i)}`);
  if (i.interviewerNames.length > 0) lines.push(`Who: ${i.interviewerNames.join(", ")}`);
  if (i.note) lines.push("", `A note from ${i.schedulerFirstName}:`, i.note);
  lines.push("");
  if (i.via === "google" && i.ownerEmail) lines.push(`Your calendar invite from ${i.ownerEmail} has been updated.`);
  else lines.push("An updated calendar invite is attached. Open it to update the interview in your calendar.");
  if (i.base) lines.push("", `Your page: ${i.base}/my`);
  lines.push("", "Reply to this email if you have a question or can't make it.");
  return { subject: i.was ? "Your interview has moved" : "Your interview details changed", body: lines.join("\n") };
}

export type CandidateCancelInput = {
  firstName: string;
  roleTitle: string;
  startsAt: Date;
  note: string | null;
  schedulerFirstName: string;
  via: "google" | "ics";
  base: string | null;
};

/** E14-REQ-21: "Your interview on <date> is cancelled", with the optional note. */
export function candidateCancelledEmail(i: CandidateCancelInput): { subject: string; body: string } {
  const lines = [`Hello ${i.firstName},`, "", `Your interview for ${i.roleTitle} on ${formatChurchWhen(i.startsAt)} is cancelled.`];
  if (i.note) lines.push("", `A note from ${i.schedulerFirstName}:`, i.note);
  if (i.base) lines.push("", `Your page: ${i.base}/my`);
  lines.push("", "Reply to this email if you have a question.");
  return { subject: `Your interview on ${dayOf(i.startsAt)} is cancelled`, body: lines.join("\n") };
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
