// A frozen copy of data/comms/interview-emails.ts as it was before the automatic emails became editable (origin/main d473624).
// automatic-emails.test.ts compares the template engine's default output with these hand-written builders.
import { formatChurchWhen } from "@/data/hiring/slots";

export * from "./legacy-interview-change-emails";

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

export const oneLine = (text: string) => text.replace(/\s*[\r\n]+\s*/g, " ").trim();

/** The event's and the invites' title: "<Title>: <Candidate> (<Role>)". */
export function interviewSummary(f: Pick<InterviewFacts, "title" | "candidateName" | "roleTitle">): string {
  return oneLine(`${f.title}: ${f.candidateName} (${f.roleTitle})`);
}

/** A phone interview's place: the number as "We'll call you at <number>". Older free-text places show as typed. */
export function phoneLine(place: string | null): string {
  const text = (place ?? "").trim();
  return /^[+(\d]/.test(text) ? `We'll call you at ${text}` : text;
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

/** E14-REQ-14, 16: "Your interview is booked". */
export function candidateInterviewEmail(i: CandidateEmailInput): { subject: string; body: string } {
  const lines = [
    `Hello ${i.firstName},`,
    "",
    `Your interview for ${i.roleTitle} is booked.`,
    "",
    ...(i.typeName ? [`Interview: ${i.typeName}, ${i.lengthMinutes} minutes`] : []),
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
export function offerInterviewEmail(i: OfferEmailInput): { subject: string; body: string } {
  const lines = [`Hello ${i.firstName},`, "", `We'd like to set up your interview for ${i.roleTitle} (${i.lengthMinutes} minutes). Please pick a time that works for you.`, ""];
  if (i.offerMode === "slots") {
    lines.push("The times we can offer (Central Time):");
    for (const s of i.slots) lines.push(`- ${formatChurchWhen(s)}`);
  } else {
    lines.push(`You'll see every open time over the next ${i.windowDays} days, in your own time zone and in Central Time.`);
  }
  if (i.typeName) lines.push("", `Interview: ${i.typeName}, ${i.lengthMinutes} minutes`);
  lines.push(i.typeName ? "" : "", `Where: ${placeLine({ placeKind: i.placeKind, place: i.place, meetUrl: null })}`);
  if (i.note) lines.push("", `A note from ${i.schedulerFirstName}:`, i.note);
  lines.push("", "Pick your time here:", "", i.url, "", "This link is personal. Don't forward it.", "", "If none of the times work, say so on that page and we'll send new ones.");
  return { subject: "Pick a time for your interview", body: lines.join("\n") };
}

export type RequestEmailInput = {
  candidateName: string;
  roleTitle: string;
  typeName: string | null;
  title: string;
  lengthMinutes: number;
  startsAt: Date;
  /** The one-click Confirm link (a signed token), or null when no app secret is set. */
  confirmUrl: string | null;
  profileUrl: string | null;
};

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/**
 * The staff email "<Name> requested <time> for <role>" with a big Confirm button and an "Offer other times"
 * link. Only the candidate's name, the role, the type, the length and the time (no address, no note).
 */
export function requestedTimeEmail(i: RequestEmailInput): { subject: string; text: string; html: string } {
  const when = formatChurchWhen(i.startsAt);
  const kind = i.typeName ?? i.title;
  const subject = oneLine(`${i.candidateName} requested ${when} for ${i.roleTitle}`);
  const text = [
    `${i.candidateName} asked for ${when} (${kind}, ${i.lengthMinutes} minutes) for ${i.roleTitle}.`,
    "",
    "Nothing is booked yet. Check your calendars, then confirm.",
    ...(i.confirmUrl ? ["", `Confirm: ${i.confirmUrl}`] : []),
    ...(i.profileUrl ? ["", `Offer other times: ${i.profileUrl}`] : []),
  ].join("\n");
  const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif";
  const button = i.confirmUrl
    ? `<p style="margin:0 0 16px;"><a href="${escapeHtml(i.confirmUrl)}" style="display:inline-block;background:#5F483D;color:#ffffff;font-size:18px;font-weight:600;text-decoration:none;padding:14px 32px;border-radius:8px;">Confirm</a></p>`
    : "";
  const other = i.profileUrl ? `<p style="font-size:16px;margin:0 0 16px;"><a href="${escapeHtml(i.profileUrl)}" style="color:#5F483D;">Offer other times</a></p>` : "";
  const html = `<!doctype html>
<html><body style="margin:0;padding:24px;background:#F7F2EB;color:#302F2E;font-family:${SANS};">
  <div style="max-width:600px;background:#ffffff;border:1px solid #EBE0C9;border-radius:8px;padding:24px;">
  <p style="font-size:13px;font-weight:600;color:#5F483D;margin:0 0 16px;">Christ Community Church</p>
  <p style="font-size:16px;line-height:1.5;margin:0 0 16px;">${escapeHtml(i.candidateName)} asked for <b>${escapeHtml(when)}</b> (${escapeHtml(kind)}, ${i.lengthMinutes} minutes) for ${escapeHtml(i.roleTitle)}.</p>
  <p style="font-size:16px;line-height:1.5;margin:0 0 16px;">Nothing is booked yet. Check your calendars, then confirm.</p>
  ${button}
  ${other}
  </div>
</body></html>`;
  return { subject, text, html };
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
    ...(i.typeName ? [`Interview: ${i.typeName}, ${i.lengthMinutes} minutes`] : []),
    `When: ${formatChurchWhen(i.startsAt)} (${i.lengthMinutes} minutes)`,
    `Where: ${placeLine(i)}`,
  ];
  if (i.note) lines.push("", `Note to the candidate: ${i.note}`);
  if (i.profileUrl) lines.push("", `Candidate profile: ${i.profileUrl}`);
  lines.push("", "A calendar invite is attached. Open it to add the interview to your calendar.");
  return { subject: oneLine(`Interview: ${i.candidateName} for ${i.roleTitle}`), body: lines.join("\n") };
}
