// Checks what the booking, change and cancel forms send for an interview.

import * as z from "zod";
import { normalizePhone, PHONE_ERROR } from "@/data/core/phone";
import { INTERVIEW_LENGTHS } from "./scheduling-settings";

export const INTERVIEW_TITLE_MAX = 120;
export const INTERVIEW_NOTE_MAX = 1000;
export const INTERVIEW_PLACE_MAX = 500;
export const INTERVIEW_INTERVIEWERS_MAX = 20;

export const placeKinds = ["meet", "in_person", "phone", "video"] as const;
export type PlaceKind = (typeof placeKinds)[number];
export type InterviewVia = "google" | "ics";
export type InterviewStatus = "scheduled" | "offered" | "requested" | "cancelled";

export type InterviewInput = {
  title: string;
  /** The chosen interview type's id (the server snapshots its name), or null. */
  typeId: string | null;
  startsAt: Date;
  lengthMinutes: number;
  placeKind: PlaceKind;
  place: string | null;
  note: string | null;
  /** Epic 16 story 6: staff-only. */
  interviewerNote: string | null;
  /** Story 16.5: the template it was started from, for that template's scorecard list. */
  templateId: string | null;
  interviewerIds: string[];
  /** Where the invites come from: Google (the connected calendar) or emailed `.ics` files. */
  mode: InterviewVia;
  /** The person saw "You're busy then" and books anyway. */
  force: boolean;
};

export type InterviewFieldErrors = Record<string, string>;

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** True when `text` is an `https` URL (a video link). */
export function isHttpsUrl(text: string): boolean {
  try {
    return new URL(text).protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * E14-REQ-11, 13: validates the booking form. Every problem gets a message under
 * its own field. `now` is passed in so a start in the past is refused (E14-REQ-13).
 */
export function parseInterviewInput(raw: unknown, now: Date): { ok: true; value: InterviewInput } | { ok: false; errors: InterviewFieldErrors } {
  const input = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const errors: InterviewFieldErrors = {};

  const title = typeof input.title === "string" ? input.title.trim() : "";
  if (title.length < 1 || title.length > INTERVIEW_TITLE_MAX) errors.title = `Enter a title of 1 to ${INTERVIEW_TITLE_MAX} characters.`;
  else if (/[\r\n]/.test(title)) errors.title = "The title must be one line.";

  let startsAt = new Date(Number.NaN);
  if (typeof input.startsAt === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(input.startsAt)) startsAt = new Date(input.startsAt);
  if (Number.isNaN(startsAt.getTime())) errors.startsAt = "Choose a date and time.";
  else if (startsAt.getTime() <= now.getTime()) errors.startsAt = "Choose a time that hasn't passed.";

  const length = typeof input.lengthMinutes === "number" ? input.lengthMinutes : typeof input.lengthMinutes === "string" && /^\d{1,4}$/.test(input.lengthMinutes.trim()) ? Number(input.lengthMinutes) : Number.NaN;
  if (!(INTERVIEW_LENGTHS as readonly number[]).includes(length)) {
    errors.lengthMinutes = "Choose 30, 60 or 90 minutes.";
  }

  const mode: InterviewVia = input.mode === "ics" ? "ics" : "google";
  const placeKind = (placeKinds as readonly unknown[]).includes(input.placeKind) ? (input.placeKind as PlaceKind) : null;
  const placeText = typeof input.place === "string" ? input.place.trim() : "";
  let place: string | null = null;
  if (!placeKind) errors.placeKind = "Choose where the interview is.";
  else if (placeKind === "meet") {
    if (mode === "ics") errors.placeKind = "Google Meet needs the connected calendar. Choose another place for email invites.";
  } else if (placeText.length === 0) {
    errors.place = placeKind === "phone" ? "Enter the phone details." : placeKind === "video" ? "Paste the video link." : "Enter where the interview is.";
  } else if (placeText.length > INTERVIEW_PLACE_MAX) {
    errors.place = `Use ${INTERVIEW_PLACE_MAX} characters or fewer.`;
  } else if (placeKind === "video" && !isHttpsUrl(placeText)) {
    errors.place = "The video link must start with https://.";
  } else if (placeKind === "phone") {
    // The number to call: stored as E.164 (+15551234567).
    place = normalizePhone(placeText);
    if (!place) errors.place = PHONE_ERROR;
  } else place = placeText;

  const noteText = typeof input.note === "string" ? input.note.trim() : "";
  if ([...noteText].length > INTERVIEW_NOTE_MAX) errors.note = `Use ${INTERVIEW_NOTE_MAX.toLocaleString("en-US")} characters or fewer.`;

  const forInterviewers = typeof input.interviewerNote === "string" ? input.interviewerNote.trim() : "";
  if ([...forInterviewers].length > INTERVIEW_NOTE_MAX) errors.interviewerNote = `Use ${INTERVIEW_NOTE_MAX.toLocaleString("en-US")} characters or fewer.`;

  const ids = Array.isArray(input.interviewerIds) ? input.interviewerIds : [];
  const interviewerIds = [...new Set(ids.filter((id): id is string => typeof id === "string" && UUID.test(id)).map((id) => id.toLowerCase()))];
  if (ids.some((id) => typeof id !== "string" || !UUID.test(id))) errors.interviewerIds = "Choose interviewers from the list.";
  else if (interviewerIds.length > INTERVIEW_INTERVIEWERS_MAX) errors.interviewerIds = `Choose ${INTERVIEW_INTERVIEWERS_MAX} interviewers or fewer.`;

  if (Object.keys(errors).length > 0 || !placeKind) return { ok: false, errors };
  return {
    ok: true,
    value: { title, typeId: typeof input.typeId === "string" && input.typeId.length <= 40 ? input.typeId : null, startsAt, lengthMinutes: length, placeKind, place, note: noteText || null, interviewerNote: forInterviewers || null, templateId: z.uuid().safeParse(input.templateId).data ?? null, interviewerIds, mode, force: input.force === true },
  };
}

// ---------------------------------------------------------------------------
// Story 14.3: change, cancel and the changes made in Google

export const CANCEL_NOTE_MAX = 1000;

/** The text of an optional note to the candidate for a cancel: trimmed, `null` when empty, or an error message. */
export function parseCancelNote(raw: unknown): { ok: true; value: string | null } | { ok: false; message: string } {
  const text = typeof raw === "string" ? raw.trim() : "";
  if ([...text].length > CANCEL_NOTE_MAX) return { ok: false, message: `Use ${CANCEL_NOTE_MAX.toLocaleString("en-US")} characters or fewer.` };
  return { ok: true, value: text || null };
}

/** The booking form of a Change: the same checks as a new booking, but a start that did not move may have begun already. */
export function parseInterviewChange(
  raw: unknown,
  now: Date,
  existing: { via: InterviewVia; startsAt: Date | null; lengthMinutes?: number },
): { ok: true; value: InterviewInput & { notify: boolean } } | { ok: false; errors: InterviewFieldErrors } {
  const input = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  // The mode of a change is the interview's own: Google events stay on Google, `.ics` interviews stay on email.
  // A length or start the interview already has (a move made in Google can leave 10 minutes) may be kept as is.
  const keepLength = existing.lengthMinutes !== undefined && Number(input.lengthMinutes) === existing.lengthMinutes;
  const parsed = parseInterviewInput({ ...input, mode: existing.via, ...(keepLength ? { lengthMinutes: INTERVIEW_LENGTHS[0] } : {}) }, new Date(0));
  if (!parsed.ok) return parsed;
  if (keepLength) parsed.value.lengthMinutes = existing.lengthMinutes!;
  if (!existing.startsAt || parsed.value.startsAt.getTime() !== existing.startsAt.getTime()) {
    if (parsed.value.startsAt.getTime() <= now.getTime()) return { ok: false, errors: { startsAt: "Choose a time that hasn't passed." } };
  }
  return { ok: true, value: { ...parsed.value, notify: input.notify === true } };
}
