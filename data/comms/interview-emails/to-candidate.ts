// The emails a candidate gets about their interview.

import { formatPhone } from "@/data/core/phone";
import { formatChurchWhen } from "@/data/hiring/slots";
import { CHURCH_NAME, type AutoValues } from "../automatic-emails/fields";
import { renderAutoEmail } from "../automatic-emails/render";
import { type AutoEmailKey } from "../automatic-emails/wording";
import { type InterviewFacts, placeLine } from "./event-words";

/** The church's saved wording for an email, or null for the built-in text (see `../automatic-emails/`). */
export type AutoTemplate = { subject: string; body: string } | null;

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

/** "Tuesday, March 9, 2027" and "2:00 PM CST" from `formatChurchWhen`'s "<day> at <time> <zone>". */
function whenParts(at: Date): { date: string; time: string } {
  const when = formatChurchWhen(at);
  const i = when.indexOf(" at ");
  return i < 0 ? { date: when, time: "" } : { date: when.slice(0, i), time: when.slice(i + 4) };
}

/** The location fields: `{location}` worded for any type, and one raw field per type (empty for the others). */
function placeValues(f: Pick<InterviewFacts, "placeKind" | "place" | "meetUrl">): AutoValues {
  return {
    location: placeLine(f),
    phone: f.placeKind === "phone" ? formatPhone(f.place) : "",
    video_link: f.placeKind === "video" ? (f.place ?? "") : "",
    meet_link: f.placeKind === "meet" ? (f.meetUrl ?? "") : "",
    address: f.placeKind === "in_person" ? (f.place ?? "") : "",
  };
}

const typeValues = (typeName: string | null | undefined, lengthMinutes: number): AutoValues => ({
  interview_type: typeName ?? "",
  interview_line: typeName ? `Interview: ${typeName}, ${lengthMinutes} minutes` : "",
  interview_length: String(lengthMinutes),
});

const noteValues = (note: string | null, schedulerFirstName: string): AutoValues => ({
  note: note ?? "",
  note_section: note ? `A note from ${schedulerFirstName}:\n${note}` : "",
  scheduler_first_name: schedulerFirstName,
});

/** The fields shared by the booked, moved and changed emails. */
function interviewValues(i: CandidateEmailInput, changed: boolean): AutoValues {
  const when = whenParts(i.startsAt);
  const calendar = i.via === "google" && i.ownerEmail
    ? changed ? `Your calendar invite from ${i.ownerEmail} has been updated.` : `You'll also get a calendar invite from ${i.ownerEmail}.`
    : changed ? "An updated calendar invite is attached. Open it to update the interview in your calendar." : "A calendar invite is attached. Open it to add the interview to your calendar.";
  return {
    first_name: i.firstName,
    role: i.roleTitle,
    church_name: CHURCH_NAME,
    interview_date: when.date,
    interview_time: when.time,
    ...typeValues(i.typeName, i.lengthMinutes),
    ...placeValues(i),
    interviewers: i.interviewerNames.join(", "),
    who_line: i.interviewerNames.length > 0 ? `Who: ${i.interviewerNames.join(", ")}` : "",
    ...noteValues(i.note, i.schedulerFirstName),
    calendar_line: calendar,
    applicant_link: i.base ? `${i.base}/my` : "",
    page_line: i.base ? `Your page: ${i.base}/my` : "",
  };
}

const render = (key: AutoEmailKey, template: AutoTemplate | undefined, values: AutoValues) => renderAutoEmail(key, template, values);

/** E14-REQ-14, 16: "Your interview is booked". */
export function candidateInterviewEmail(i: CandidateEmailInput, template?: AutoTemplate): { subject: string; body: string } {
  return render("interview_booked", template, interviewValues(i, false));
}

export type OfferEmailInput = {
  firstName: string;
  roleTitle: string;
  title: string;
  /** The interview type (Phone, Video or In person), or null. */
  typeName?: string | null;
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
export function offerInterviewEmail(i: OfferEmailInput, template?: AutoTemplate): { subject: string; body: string } {
  const times =
    i.offerMode === "slots"
      ? ["The times we can offer (Central Time):", ...i.slots.map((s) => `- ${formatChurchWhen(s)}`)].join("\n")
      : `You'll see every open time over the next ${i.windowDays} days, in your own time zone and in Central Time.`;
  return render("interview_offer", template, {
    first_name: i.firstName,
    role: i.roleTitle,
    church_name: CHURCH_NAME,
    ...typeValues(i.typeName, i.lengthMinutes),
    ...placeValues({ placeKind: i.placeKind, place: i.place, meetUrl: null }),
    ...noteValues(i.note, i.schedulerFirstName),
    offer_times: times,
    applicant_link: i.url,
  });
}

/** E15-REQ-22: neither requested time works for the interviewers; the candidate picks again from fresh open times. */
export function pickAgainEmail(i: { firstName: string; roleTitle: string; url: string }, template?: AutoTemplate): { subject: string; body: string } {
  return render("interview_pick_again", template, { first_name: i.firstName, role: i.roleTitle, church_name: CHURCH_NAME, applicant_link: i.url });
}

/** E14-REQ-46: the candidate's offered times are withdrawn. No calendar file, no link. */
export function withdrawnInterviewEmail(i: { firstName: string; roleTitle: string; note: string | null }, template?: AutoTemplate): { subject: string; body: string } {
  return render("interview_offer_withdrawn", template, {
    first_name: i.firstName,
    role: i.roleTitle,
    church_name: CHURCH_NAME,
    note: i.note ?? "",
    note_section: i.note ? `A note from us:\n${i.note}` : "",
  });
}

// ---------------------------------------------------------------------------
// Story 14.3 (E14-REQ-20, 21): moved, details changed and cancelled

export type CandidateChangeInput = CandidateEmailInput & {
  /** The start and length before the change, shown as "Was:" when the time moved. */
  was: { startsAt: Date; lengthMinutes: number } | null;
};

/**
 * E14-REQ-20: "Your interview has moved" (the start or length changed; "Was:" on its own line above the new time) or
 * "Your interview details changed" (the place, the interviewers, or a note the sender chose to share).
 */
export function candidateChangedEmail(i: CandidateChangeInput, template?: AutoTemplate): { subject: string; body: string } {
  const values = interviewValues(i, true);
  if (!i.was) return render("interview_changed", template, values);
  const was = whenParts(i.was.startsAt);
  return render("interview_moved", template, { ...values, previous_date: was.date, previous_time: was.time, previous_length: String(i.was.lengthMinutes) });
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
export function candidateCancelledEmail(i: CandidateCancelInput, template?: AutoTemplate): { subject: string; body: string } {
  const when = whenParts(i.startsAt);
  return render("interview_cancelled", template, {
    first_name: i.firstName,
    role: i.roleTitle,
    church_name: CHURCH_NAME,
    interview_date: when.date,
    interview_time: when.time,
    ...noteValues(i.note, i.schedulerFirstName),
    applicant_link: i.base ? `${i.base}/my` : "",
    page_line: i.base ? `Your page: ${i.base}/my` : "",
  });
}
