import { formatPhone } from "@/src/core/phone";
import { formatChurchWhen } from "@/src/hiring/slots";
import { CHURCH_NAME, renderAutoEmail, type AutoEmailKey, type AutoValues } from "./automatic-emails";

/** The church's saved wording for an email, or null for the built-in text (see `./automatic-emails`). */
export type AutoTemplate = { subject: string; body: string } | null;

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

/** A phone interview's place: the number as "We'll call you at <number>". Older free-text places show as typed. */
export function phoneLine(place: string | null): string {
  const text = (place ?? "").trim();
  return /^[+(\d]/.test(text) ? `We'll call you at ${formatPhone(text)}` : text;
}

/** Where the interview is, in one line. A Meet interview without its link yet says the invite carries it. */
export function placeLine(f: Pick<InterviewFacts, "placeKind" | "place" | "meetUrl">): string {
  switch (f.placeKind) {
    case "meet":
      return f.meetUrl ? `Google Meet: ${f.meetUrl}` : "Google Meet (the link is in your calendar invite, or we'll email it to you)";
    case "phone":
      return phoneLine(f.place);
    case "video":
      return `Video call: ${f.place ?? ""}`.trim();
    default:
      return f.place ?? "";
  }
}

/** The `LOCATION` of an event or `.ics`: the Meet link, the address, the phone details or the video link. */
export function locationText(f: Pick<InterviewFacts, "placeKind" | "place" | "meetUrl">): string | null {
  if (f.placeKind === "meet") return f.meetUrl;
  if (f.placeKind === "phone") return phoneLine(f.place) || null;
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
 * The staff email "<Name> requested <time> for <role>" with a big Confirm button and an "Offer other times"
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
  const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif";
  const bigButton = (url: string, label: string, style: string) =>
    `<a href="${escapeHtml(url)}" style="display:inline-block;${style}font-size:18px;font-weight:600;text-decoration:none;padding:12px 30px;border:2px solid #5F483D;border-radius:8px;margin:0 8px 8px 0;">${label}</a>`;
  const buttons = [
    i.confirmUrl ? bigButton(i.confirmUrl, "Confirm", "background:#5F483D;color:#ffffff;") : "",
    declineUrl ? bigButton(declineUrl, "Doesn&#39;t work", "background:#ffffff;color:#5F483D;") : "",
  ].join("");
  const button = buttons ? `<p style="margin:0 0 8px;">${buttons}</p>` : "";
  const other = i.profileUrl ? `<p style="font-size:16px;margin:0 0 16px;"><a href="${escapeHtml(i.profileUrl)}" style="color:#5F483D;">${profileLabel}</a></p>` : "";
  const paragraph = (inner: string) => `<p style="font-size:16px;line-height:1.5;margin:0 0 16px;">${inner}</p>`;
  const opening = `${escapeHtml(asked).replace(escapeHtml(when), `<b>${escapeHtml(when)}</b>`)} (${escapeHtml(kind)}, ${i.lengthMinutes} minutes) for ${escapeHtml(i.roleTitle)}.`;
  const html = `<!doctype html>
<html><body style="margin:0;padding:24px;background:#F7F2EB;color:#302F2E;font-family:${SANS};">
  <div style="max-width:600px;background:#ffffff;border:1px solid #EBE0C9;border-radius:8px;padding:24px;">
  <p style="font-size:13px;font-weight:600;color:#5F483D;margin:0 0 16px;">Christ Community Church</p>
  ${paragraph(opening)}
  ${paragraph(escapeHtml(next))}
  ${backup ? paragraph(escapeHtml(group ? `Backup choice: ${formatChurchWhen(i.backupStartsAt!)}, asked about only if the first doesn't work.` : backup)) : ""}
  ${button}
  ${other}
  </div>
</body></html>`;
  return { subject, text, html };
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
