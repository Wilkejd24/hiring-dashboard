// How an interview's title, place and calendar event read.

import { formatPhone } from "@/data/core/phone";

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

/** The base address of the app for the candidate (the jobs address; links for staff use `staffBaseUrl`), without a trailing slash, or null when it is not set. */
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
