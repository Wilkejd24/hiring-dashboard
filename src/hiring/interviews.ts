import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { person, user } from "@/src/core/schema";
import type { Tx } from "@/src/platform/db";
import { applicationIdSchema } from "./candidates";
import * as schema from "./schema";

/**
 * Epic 14, story 14.2 (E14-REQ-10..19): an application's interviews. Input
 * checks and the reads and writes inside one transaction; the Google and email
 * calls are orchestrated in `src/access/interviews.ts`. Times are UTC in the
 * database and church time on screen (D14-9).
 */

export const INTERVIEW_TITLE_MAX = 120;
export const INTERVIEW_NOTE_MAX = 1000;
export const INTERVIEW_PLACE_MAX = 500;
export const INTERVIEW_LENGTH_MIN = 15;
export const INTERVIEW_LENGTH_MAX = 240;
export const INTERVIEW_INTERVIEWERS_MAX = 20;

export const placeKinds = ["meet", "in_person", "phone", "video"] as const;
export type PlaceKind = (typeof placeKinds)[number];
export type InterviewVia = "google" | "ics";
export type InterviewStatus = "scheduled" | "offered" | "cancelled";

export type InterviewInput = {
  title: string;
  startsAt: Date;
  lengthMinutes: number;
  placeKind: PlaceKind;
  place: string | null;
  note: string | null;
  interviewerIds: string[];
  /** Where the invites come from: Google (the connected calendar) or emailed `.ics` files. */
  mode: InterviewVia;
  /** The person saw "You're busy then" and books anyway. */
  force: boolean;
};

export type InterviewFieldErrors = Record<string, string>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
  if (!Number.isInteger(length) || length < INTERVIEW_LENGTH_MIN || length > INTERVIEW_LENGTH_MAX) {
    errors.lengthMinutes = `Enter a whole number from ${INTERVIEW_LENGTH_MIN} to ${INTERVIEW_LENGTH_MAX} minutes.`;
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
  } else place = placeText;

  const noteText = typeof input.note === "string" ? input.note.trim() : "";
  if ([...noteText].length > INTERVIEW_NOTE_MAX) errors.note = `Use ${INTERVIEW_NOTE_MAX.toLocaleString("en-US")} characters or fewer.`;

  const ids = Array.isArray(input.interviewerIds) ? input.interviewerIds : [];
  const interviewerIds = [...new Set(ids.filter((id): id is string => typeof id === "string" && UUID.test(id)).map((id) => id.toLowerCase()))];
  if (ids.some((id) => typeof id !== "string" || !UUID.test(id))) errors.interviewerIds = "Choose interviewers from the list.";
  else if (interviewerIds.length > INTERVIEW_INTERVIEWERS_MAX) errors.interviewerIds = `Choose ${INTERVIEW_INTERVIEWERS_MAX} interviewers or fewer.`;

  if (Object.keys(errors).length > 0 || !placeKind) return { ok: false, errors };
  return {
    ok: true,
    value: { title, startsAt, lengthMinutes: length, placeKind, place, note: noteText || null, interviewerIds, mode, force: input.force === true },
  };
}

export type InterviewContext = {
  applicationId: string;
  roleId: string;
  roleTitle: string;
  personName: string;
  email: string | null;
  outcome: string | null;
  archivedAt: Date | null;
};

/** The application's facts the booking needs. Null when the application is unknown. */
export async function interviewContextTx(tx: Tx, applicationId: string): Promise<InterviewContext | null> {
  if (!applicationIdSchema.safeParse(applicationId).success) return null;
  const [row] = await tx
    .select({
      applicationId: schema.application.id,
      roleId: schema.role.id,
      roleTitle: schema.role.title,
      personName: person.name,
      email: person.email,
      outcome: schema.application.outcome,
      archivedAt: person.archivedAt,
    })
    .from(schema.application)
    .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId))
    .innerJoin(person, eq(person.id, schema.application.personId))
    .where(eq(schema.application.id, applicationId));
  return row ?? null;
}

export type StaffChoice = { id: string; name: string; email: string };

/** The active staff users, by name: who can be an interviewer (E14-REQ-11). */
export async function activeStaffTx(tx: Tx): Promise<StaffChoice[]> {
  return tx
    .select({ id: user.id, name: user.name, email: user.email })
    .from(user)
    .where(eq(user.active, true))
    .orderBy(asc(sql`lower(${user.name})`), asc(user.id));
}

/** The staff users with these ids (only the active ones with `activeOnly`), in id order (the order their locks are taken in). */
export async function staffByIdsTx(tx: Tx, ids: string[], options: { activeOnly?: boolean } = {}): Promise<StaffChoice[]> {
  if (ids.length === 0) return [];
  return tx
    .select({ id: user.id, name: user.name, email: user.email })
    .from(user)
    .where(options.activeOnly ? and(inArray(user.id, ids), eq(user.active, true)) : inArray(user.id, ids))
    .orderBy(asc(user.id));
}

/**
 * E14-REQ-14: one transaction advisory lock per interviewer, in id order
 * (`interview-schedule:<user id>`), so two bookings for the same person cannot
 * both take the same time. Held until the transaction ends.
 */
export async function lockInterviewersTx(tx: Tx, userIds: string[]): Promise<void> {
  for (const id of [...new Set(userIds)].sort()) {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`interview-schedule:${id}`}, 0))`);
  }
}

/** The interview id without dashes: the Google event id (a retried insert cannot make a second event). */
export function eventIdOf(interviewId: string): string {
  return interviewId.replaceAll("-", "");
}

export type NewInterview = {
  id: string;
  applicationId: string;
  input: InterviewInput;
  via: InterviewVia;
  scheduledBy: string;
  calendarOwnerId: string | null;
  googleEventId: string | null;
  icalUid: string;
  sequence: number;
  meetUrl: string | null;
  interviewerIds: string[];
};

/** Saves a Scheduled interview and its interviewers. */
export async function insertInterviewTx(tx: Tx, n: NewInterview): Promise<void> {
  const now = new Date();
  await tx.insert(schema.interview).values({
    id: n.id,
    applicationId: n.applicationId,
    title: n.input.title,
    status: "scheduled",
    startsAt: n.input.startsAt,
    lengthMinutes: n.input.lengthMinutes,
    placeKind: n.input.placeKind,
    place: n.input.placeKind === "meet" ? null : n.input.place,
    meetUrl: n.meetUrl,
    note: n.input.note,
    via: n.via,
    googleEventId: n.googleEventId,
    icalUid: n.icalUid,
    sequence: n.sequence,
    scheduledBy: n.scheduledBy,
    calendarOwnerId: n.calendarOwnerId,
    createdAt: now,
    updatedAt: now,
  });
  await tx.insert(schema.interviewInterviewer).values(n.interviewerIds.map((userId) => ({ interviewId: n.id, userId, createdAt: now })));
}

export type InterviewItem = {
  id: string;
  title: string;
  status: InterviewStatus;
  /** Scheduled with its end in the past (E14-REQ-18). */
  held: boolean;
  startsAt: Date | null;
  endsAt: Date | null;
  lengthMinutes: number;
  placeKind: PlaceKind;
  place: string | null;
  meetUrl: string | null;
  via: InterviewVia | null;
  interviewers: string[];
  /** Story 14.5: an Offered interview's mode, window, hand-picked times and the candidate's "none work" answer. */
  offer: OfferItem | null;
  /** Story 14.5: booked by email invite because Google didn't respond at the pick; not yet dismissed. */
  fallbackAt: Date | null;
};

export type OfferItem = {
  mode: "open" | "slots";
  windowDays: number | null;
  offeredAt: Date;
  slots: { at: Date; passed: boolean }[];
  /** Every hand-picked time has passed (E14-REQ-45 "All offered times have passed"). */
  allPassed: boolean;
  noneWorkAt: Date | null;
  noneWorkNote: string | null;
};

/** E14-REQ-18: the application's interviews, soonest first, with the interviewers' names. */
export async function listInterviewsTx(tx: Tx, applicationId: string, now: Date): Promise<InterviewItem[]> {
  if (!applicationIdSchema.safeParse(applicationId).success) return [];
  const rows = await tx
    .select()
    .from(schema.interview)
    .where(eq(schema.interview.applicationId, applicationId))
    .orderBy(asc(schema.interview.startsAt), asc(schema.interview.id));
  if (rows.length === 0) return [];
  const people = await tx
    .select({ interviewId: schema.interviewInterviewer.interviewId, name: user.name })
    .from(schema.interviewInterviewer)
    .innerJoin(user, eq(user.id, schema.interviewInterviewer.userId))
    .where(inArray(schema.interviewInterviewer.interviewId, rows.map((r) => r.id)))
    .orderBy(asc(sql`lower(${user.name})`), asc(user.id));
  const slotRows = await tx
    .select({ interviewId: schema.interviewSlot.interviewId, startsAt: schema.interviewSlot.startsAt })
    .from(schema.interviewSlot)
    .where(inArray(schema.interviewSlot.interviewId, rows.map((r) => r.id)))
    .orderBy(asc(schema.interviewSlot.startsAt));
  return rows.map((r) => {
    const slots = slotRows.filter((s) => s.interviewId === r.id).map((s) => s.startsAt);
    const endsAt = r.startsAt ? new Date(r.startsAt.getTime() + r.lengthMinutes * 60_000) : null;
    return {
      id: r.id,
      title: r.title,
      status: r.status,
      held: r.status === "scheduled" && endsAt !== null && endsAt.getTime() <= now.getTime(),
      startsAt: r.startsAt,
      endsAt,
      lengthMinutes: r.lengthMinutes,
      placeKind: r.placeKind,
      place: r.place,
      meetUrl: r.meetUrl,
      via: r.via,
      interviewers: people.filter((p) => p.interviewId === r.id).map((p) => p.name),
      offer:
        r.status === "offered" && r.offerMode && r.offeredAt
          ? {
              mode: r.offerMode,
              windowDays: r.windowDays,
              offeredAt: r.offeredAt,
              slots: slots.map((at) => ({ at, passed: at.getTime() <= now.getTime() })),
              allPassed: r.offerMode === "slots" && slots.length > 0 && slots.every((s) => s.getTime() <= now.getTime()),
              noneWorkAt: r.noneWorkAt,
              noneWorkNote: r.noneWorkNote,
            }
          : null,
      fallbackAt: r.status === "scheduled" && r.fallbackAt && !r.fallbackDismissedAt ? r.fallbackAt : null,
    };
  });
}

/** E14-REQ-19: the Google event ids of the application's interviews that start in the future (still Scheduled). */
export async function futureGoogleEventIdsTx(tx: Tx, applicationIds: string[], now: Date): Promise<string[]> {
  if (applicationIds.length === 0) return [];
  const rows = await tx
    .select({ eventId: schema.interview.googleEventId })
    .from(schema.interview)
    .where(
      sql`${schema.interview.applicationId} in (${sql.join(
        applicationIds.map((id) => sql`${id}::uuid`),
        sql`, `,
      )}) and ${schema.interview.status} = 'scheduled' and ${schema.interview.via} = 'google' and ${schema.interview.googleEventId} is not null and ${schema.interview.startsAt} > ${now.toISOString()}::timestamptz`,
    );
  return rows.flatMap((r) => (r.eventId ? [r.eventId] : []));
}
