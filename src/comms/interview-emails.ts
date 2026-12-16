import { formatChurchWhen } from "@/src/hiring/slots";

/**
 * Epic 14, story 14.2 (E14-REQ-14, 16): the words of an interview's emails and of
 * the Google event. Pure. Each text holds only what the reader may see (INV-1,
 * INV-8): the candidate's email names the interviewers but never an address of
 * staff, and the event holds the role, the note and the `/my` link (no token).
 */

export type InterviewFacts = {
  title: string;
  /** The interview type's name (a snapshot), or null. */
  typeName?: string | null;
  candidateName: string;
  roleTitle: string;
  startsAt: Date;
  lengthMinutes: number;
  placeKind: "meet" | "in_person" | "phone" | "video";
  place: string | null;
  meetUrl: string | null;
  note: string | null;
};

const oneLine = (text: string) => text.replace(/\s*[\r\n]+\s*/g, " ").trim();

/** The event's and the invites' title: "<Title>: <Candidate> (<Role>)". */
export function interviewSummary(f: Pick<InterviewFacts, "title" | "candidateName" | "roleTitle">): string {
  return oneLine(`${f.title}: ${f.candidateName} (${f.roleTitle})`);
}

/** Where the interview is, in one line. A Meet interview without its link yet says the invite carries it. */
export function placeLine(f: Pick<InterviewFacts, "placeKind" | "place" | "meetUrl">): string {
  switch (f.placeKind) {
    case "meet":
      return f.meetUrl ? `Google Meet: ${f.meetUrl}` : "Google Meet (the link is in your calendar invite, or we'll email it to you)";
    case "phone":
      return `Phone: ${f.place ?? ""}`.trim();
    case "video":
      return `Video call: ${f.place ?? ""}`.trim();
    default:
      return f.place ?? "";
  }
}

/** The `LOCATION` of an event or `.ics`: the Meet link, the address, the phone details or the video link. */
export function locationText(f: Pick<InterviewFacts, "placeKind" | "place" | "meetUrl">): string | null {
  if (f.placeKind === "meet") return f.meetUrl;
  return f.place;
}

/** The base address of the app, without a trailing slash, or null when it is not set. */
export function appBaseUrl(env: Record<string, string | undefined> = process.env): string | null {
  const base = env.BETTER_AUTH_URL?.trim().replace(/\/+$/, "");
  return base || null;
}

/** E14-REQ-14: the Google event's description: the role, the note and the `/my` page (no token). */
export function eventDescription(f: Pick<InterviewFacts, "roleTitle" | "note" | "typeName">, base: string | null): string {
  const lines = [`Role: ${f.roleTitle}`];
  if (f.typeName) lines.push(`Interview: ${f.typeName}`);
  if (f.note) lines.push("", f.note);
  if (base) lines.push("", `Candidate page: ${base}/my`);
  return lines.join("\n");
}

export type CandidateEmailInput = InterviewFacts & {
  firstName: string;
  interviewerNames: string[];
  schedulerFirstName: string;
  /** `google`: Google sends the invite from the calendar owner. `ics`: the invite is attached. */
  via: "google" | "ics";
  /** The calendar owner's Google address, for the Google path (E14-REQ-14). */
  ownerEmail: string | null;
  base: string | null;
};

/** E14-REQ-14, 16: "Your interview is booked". */
export function candidateInterviewEmail(i: CandidateEmailInput): { subject: string; body: string } {
  const lines = [
    `Hello ${i.firstName},`,
    "",
    `Your interview for ${i.roleTitle} is booked.`,
    "",
    ...(i.typeName ? [`Interview: ${i.typeName}`] : []),
    `When: ${formatChurchWhen(i.startsAt)} (${i.lengthMinutes} minutes)`,
    `Where: ${placeLine(i)}`,
  ];
  if (i.interviewerNames.length > 0) lines.push(`Who: ${i.interviewerNames.join(", ")}`);
  if (i.note) lines.push("", `A note from ${i.schedulerFirstName}:`, i.note);
  lines.push("");
  if (i.via === "google" && i.ownerEmail) lines.push(`You'll also get a calendar invite from ${i.ownerEmail}.`);
  else lines.push("A calendar invite is attached. Open it to add the interview to your calendar.");
  if (i.base) lines.push("", `Your page: ${i.base}/my`);
  lines.push("", "Reply to this email if you have a question or can't make it.");
  return { subject: "Your interview is booked", body: lines.join("\n") };
}

export type OfferEmailInput = {
  firstName: string;
  roleTitle: string;
  title: string;
  lengthMinutes: number;
  placeKind: InterviewFacts["placeKind"];
  place: string | null;
  note: string | null;
  schedulerFirstName: string;
  /** `open`: any of the hiring manager's open times; `slots`: these starts only. */
  offerMode: "open" | "slots";
  windowDays: number;
  slots: Date[];
  /** The personal link to `/my/open/<token>`. */
  url: string;
};

/** E14-REQ-41: "Pick a time for your interview": the offered times (church time) and the personal link. */
export function offerInterviewEmail(i: OfferEmailInput): { subject: string; body: string } {
  const lines = [`Hello ${i.firstName},`, "", `We'd like to set up your interview for ${i.roleTitle} (${i.lengthMinutes} minutes). Please pick a time that works for you.`, ""];
  if (i.offerMode === "slots") {
    lines.push("The times we can offer (Central Time):");
    for (const s of i.slots) lines.push(`- ${formatChurchWhen(s)}`);
  } else {
    lines.push(`You'll see every open time over the next ${i.windowDays} days, in your own time zone and in Central Time.`);
  }
  lines.push("", `Where: ${placeLine({ placeKind: i.placeKind, place: i.place, meetUrl: null })}`);
  if (i.note) lines.push("", `A note from ${i.schedulerFirstName}:`, i.note);
  lines.push("", "Pick your time here:", "", i.url, "", "This link is personal. Don't forward it.", "", "If none of the times work, say so on that page and we'll send new ones.");
  return { subject: "Pick a time for your interview", body: lines.join("\n") };
}

/** E14-REQ-46: the candidate's offered times are withdrawn. No calendar file, no link. */
export function withdrawnInterviewEmail(i: { firstName: string; roleTitle: string; note: string | null }): { subject: string; body: string } {
  const lines = [`Hello ${i.firstName},`, "", `We've withdrawn the interview times we offered for ${i.roleTitle}. You don't need to do anything.`];
  if (i.note) lines.push("", "A note from us:", i.note);
  lines.push("", "Reply to this email if you have a question.");
  return { subject: "Your interview times are withdrawn", body: lines.join("\n") };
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
    ...(i.typeName ? [`Interview: ${i.typeName}`] : []),
    `When: ${formatChurchWhen(i.startsAt)} (${i.lengthMinutes} minutes)`,
    `Where: ${placeLine(i)}`,
  ];
  if (i.note) lines.push("", `Note to the candidate: ${i.note}`);
  if (i.profileUrl) lines.push("", `Candidate profile: ${i.profileUrl}`);
  lines.push("", "A calendar invite is attached. Open it to add the interview to your calendar.");
  return { subject: oneLine(`Interview: ${i.candidateName} for ${i.roleTitle}`), body: lines.join("\n") };
}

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
