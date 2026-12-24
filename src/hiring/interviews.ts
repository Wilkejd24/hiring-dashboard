import { templateScorecardItemsTx } from "./scorecards";
import * as z from "zod";
import { normalizePhone, PHONE_ERROR } from "@/src/core/phone";
import { and, asc, eq, inArray, ne, sql } from "drizzle-orm";
import { person, user } from "@/src/core/schema";
import { can, type Access } from "@/src/identity/permissions";
import { accessColumns, whoCan } from "@/src/identity/who-can";
import type { Tx } from "@/src/platform/db";
import { applicationIdSchema } from "./candidates";
import * as schema from "./schema";
import { INTERVIEW_LENGTHS } from "./scheduling-settings";

/**
 * Epic 14, story 14.2 (E14-REQ-10..19): an application's interviews. Input
 * checks and the reads and writes inside one transaction; the Google and email
 * calls are orchestrated in `src/access/interviews.ts`. Times are UTC in the
 * database and church time on screen (D14-9).
 */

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

export type InterviewContext = {
  /** The phone given on the application, else the person's own. Prefills a phone interview. */
  phone?: string | null;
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
      phone: sql<string | null>`coalesce(${schema.application.contactPhone}, ${person.phone})`,
      outcome: schema.application.outcome,
      archivedAt: person.archivedAt,
    })
    .from(schema.application)
    .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId))
    .innerJoin(person, eq(person.id, schema.application.personId))
    .where(eq(schema.application.id, applicationId));
  return row ?? null;
}

/** `hiring`: they may view candidates, so they may be asked and emailed about one (story 19.1). Checked again when sending. */
export type StaffChoice = { id: string; name: string; email: string; hiring: boolean };

const staffChoice = { id: user.id, name: user.name, email: user.email, ...accessColumns };
const choices = (rows: ({ id: string; name: string; email: string } & Access)[]): StaffChoice[] =>
  rows.map((row) => ({ id: row.id, name: row.name, email: row.email, hiring: can(row, "candidate.view") }));

/** The active users who may view candidates, by name: who can be an interviewer (E14-REQ-11; story 19.1). */
export async function activeStaffTx(tx: Tx): Promise<StaffChoice[]> {
  const rows = await tx
    .select(staffChoice)
    .from(user)
    .where(and(eq(user.active, true), whoCan("candidate.view")))
    .orderBy(asc(sql`lower(${user.name})`), asc(user.id));
  return choices(rows);
}

/** The staff users with these ids (only the active ones who may view candidates with `activeOnly`), in id order (the order their locks are taken in). */
export async function staffByIdsTx(tx: Tx, ids: string[], options: { activeOnly?: boolean } = {}): Promise<StaffChoice[]> {
  if (ids.length === 0) return [];
  const rows = await tx
    .select(staffChoice)
    .from(user)
    .where(options.activeOnly ? and(inArray(user.id, ids), eq(user.active, true), whoCan("candidate.view")) : inArray(user.id, ids))
    .orderBy(asc(user.id));
  return choices(rows);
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
  typeName: string | null;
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
    typeName: n.typeName,
    status: "scheduled",
    startsAt: n.input.startsAt,
    lengthMinutes: n.input.lengthMinutes,
    placeKind: n.input.placeKind,
    place: n.input.placeKind === "meet" ? null : n.input.place,
    meetUrl: n.meetUrl,
    note: n.input.note,
    scorecardItems: await templateScorecardItemsTx(tx, n.input.templateId),
    interviewerNote: n.input.interviewerNote,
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
  typeName: string | null;
  status: InterviewStatus;
  /** Scheduled with its end in the past (E14-REQ-18). */
  held: boolean;
  /** The start has passed (it may still be going). */
  started: boolean;
  startsAt: Date | null;
  endsAt: Date | null;
  lengthMinutes: number;
  placeKind: PlaceKind;
  place: string | null;
  meetUrl: string | null;
  via: InterviewVia | null;
  interviewers: string[];
  /** Epic 16 story 6: staff-only notes for the interviewers. */
  interviewerNote: string | null;
  /** Story 14.3: what Change needs to fill in the dialog, and what the card says about a cancel or a change made in Google. */
  note: string | null;
  interviewerIds: string[];
  /** The interviewer who cannot be removed: the calendar owner (Google) or the scheduler (`.ics`). */
  lockedInterviewerId: string;
  googleChange: "moved" | "cancelled" | null;
  cancelledByName: string | null;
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
  /** `requested`: the candidate asked for this time; nothing is booked until staff confirm. */
  requested: {
    startsAt: Date;
    at: Date;
    passed: boolean;
    backup: { startsAt: Date; passed: boolean } | null;
    /** Story 15.3: the first choice didn't work, so this is the backup. */
    backupRound: boolean;
    /** Story 15.3: with two or more interviewers, who has and hasn't answered; null with one. */
    group: { userId: string; name: string; answer: "confirmed" | "declined" | null; isMe: boolean; replaceable: boolean }[] | null;
  } | null;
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
    .select({ interviewId: schema.interviewInterviewer.interviewId, userId: schema.interviewInterviewer.userId, name: user.name })
    .from(schema.interviewInterviewer)
    .innerJoin(user, eq(user.id, schema.interviewInterviewer.userId))
    .where(inArray(schema.interviewInterviewer.interviewId, rows.map((r) => r.id)))
    .orderBy(asc(sql`lower(${user.name})`), asc(user.id));
  const cancellerIds = [...new Set(rows.flatMap((r) => (r.cancelledBy ? [r.cancelledBy] : [])))];
  const cancellers = new Map((await staffByIdsTx(tx, cancellerIds)).map((s) => [s.id, s.name]));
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
      typeName: r.typeName,
      status: r.status,
      held: r.status === "scheduled" && endsAt !== null && endsAt.getTime() <= now.getTime(),
      started: r.startsAt !== null && r.startsAt.getTime() <= now.getTime(),
      startsAt: r.startsAt,
      endsAt,
      lengthMinutes: r.lengthMinutes,
      placeKind: r.placeKind,
      place: r.place,
      meetUrl: r.meetUrl,
      via: r.via,
      interviewers: people.filter((p) => p.interviewId === r.id).map((p) => p.name),
      offer:
        (r.status === "offered" || r.status === "requested") && r.offerMode && r.offeredAt
          ? {
              mode: r.offerMode,
              windowDays: r.windowDays,
              offeredAt: r.offeredAt,
              slots: slots.map((at) => ({ at, passed: at.getTime() <= now.getTime() })),
              allPassed: r.offerMode === "slots" && slots.length > 0 && slots.every((s) => s.getTime() <= now.getTime()),
              noneWorkAt: r.noneWorkAt,
              noneWorkNote: r.noneWorkNote,
              requested:
                r.status === "requested" && r.requestedStartsAt && r.requestedAt
                  ? {
                      startsAt: r.requestedStartsAt,
                      at: r.requestedAt,
                      passed: r.requestedStartsAt.getTime() <= now.getTime(),
                      backup: r.backupStartsAt ? { startsAt: r.backupStartsAt, passed: r.backupStartsAt.getTime() <= now.getTime() } : null,
                      backupRound: r.firstDeclinedAt !== null,
                      group: null,
                    }
                  : null,
            }
          : null,
      fallbackAt: r.status === "scheduled" && r.fallbackAt && !r.fallbackDismissedAt ? r.fallbackAt : null,
      note: r.note,
      interviewerNote: r.interviewerNote,
      interviewerIds: people.filter((p) => p.interviewId === r.id).map((p) => p.userId),
      lockedInterviewerId: r.calendarOwnerId ?? r.scheduledBy,
      googleChange: r.googleChange,
      cancelledByName: r.cancelledBy ? (cancellers.get(r.cancelledBy) ?? null) : null,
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

export type ChangedField = "time" | "length" | "place" | "interviewers" | "title" | "note";

export type InterviewRow = typeof schema.interview.$inferSelect;

/** The interview row, locked for the rest of the transaction. Null when unknown. */
export async function lockInterviewTx(tx: Tx, interviewId: string): Promise<InterviewRow | null> {
  if (!UUID.test(interviewId)) return null;
  const [row] = await tx.select().from(schema.interview).where(eq(schema.interview.id, interviewId)).for("update");
  return row ?? null;
}

/** The staff ids on an interview. */
export async function interviewerIdsTx(tx: Tx, interviewId: string): Promise<string[]> {
  const rows = await tx
    .select({ userId: schema.interviewInterviewer.userId })
    .from(schema.interviewInterviewer)
    .where(eq(schema.interviewInterviewer.interviewId, interviewId));
  return rows.map((r) => r.userId).sort();
}

/** Which parts of the interview differ between what is saved and what the form says. */
export function diffInterview(
  old: { title: string; startsAt: Date | null; lengthMinutes: number; placeKind: PlaceKind; place: string | null; note: string | null; interviewerIds: string[] },
  next: { title: string; startsAt: Date; lengthMinutes: number; placeKind: PlaceKind; place: string | null; note: string | null; interviewerIds: string[] },
): { fields: ChangedField[]; added: string[]; removed: string[] } {
  const fields: ChangedField[] = [];
  if (old.startsAt?.getTime() !== next.startsAt.getTime()) fields.push("time");
  if (old.lengthMinutes !== next.lengthMinutes) fields.push("length");
  const nextPlace = next.placeKind === "meet" ? null : next.place;
  if (old.placeKind !== next.placeKind || (old.place ?? null) !== (nextPlace ?? null)) fields.push("place");
  const was = new Set(old.interviewerIds);
  const is = new Set(next.interviewerIds);
  const added = next.interviewerIds.filter((id) => !was.has(id));
  const removed = old.interviewerIds.filter((id) => !is.has(id));
  if (added.length > 0 || removed.length > 0) fields.push("interviewers");
  if (old.title !== next.title) fields.push("title");
  if ((old.note ?? null) !== (next.note ?? null)) fields.push("note");
  return { fields, added, removed };
}

/** Saves a change to a Scheduled interview: its fields, its interviewers, and the new `sequence` / Meet link. */
export async function updateInterviewTx(
  tx: Tx,
  interviewId: string,
  input: InterviewInput,
  extra: { sequence: number; meetUrl: string | null; interviewerIds: string[] },
): Promise<void> {
  const now = new Date();
  await tx
    .update(schema.interview)
    .set({
      title: input.title,
      startsAt: input.startsAt,
      lengthMinutes: input.lengthMinutes,
      placeKind: input.placeKind,
      place: input.placeKind === "meet" ? null : input.place,
      meetUrl: extra.meetUrl,
      note: input.note,
      interviewerNote: input.interviewerNote,
      sequence: extra.sequence,
      updatedAt: now,
    })
    .where(eq(schema.interview.id, interviewId));
  const current = new Set(await interviewerIdsTx(tx, interviewId));
  const wanted = new Set(extra.interviewerIds);
  const drop = [...current].filter((id) => !wanted.has(id));
  const add = [...wanted].filter((id) => !current.has(id));
  if (drop.length > 0) {
    await tx.delete(schema.interviewInterviewer).where(and(eq(schema.interviewInterviewer.interviewId, interviewId), inArray(schema.interviewInterviewer.userId, drop)));
  }
  if (add.length > 0) await tx.insert(schema.interviewInterviewer).values(add.map((userId) => ({ interviewId, userId, createdAt: now })));
}

/** Marks a Scheduled interview Cancelled (by a person, or by the Google sync when `cancelledBy` is null). */
export async function markCancelledTx(tx: Tx, interviewId: string, by: { userId: string | null; note: string | null; sequence?: number; googleChange?: boolean }, now: Date): Promise<void> {
  await tx
    .update(schema.interview)
    .set({
      status: "cancelled",
      cancelledAt: now,
      cancelledBy: by.userId,
      cancelNote: by.note,
      ...(by.sequence !== undefined ? { sequence: by.sequence } : {}),
      ...(by.googleChange ? { googleChange: "cancelled" as const, googleChangeAt: now } : {}),
      updatedAt: now,
    })
    .where(eq(schema.interview.id, interviewId));
}

/** Story 19.1: how many interviews still ahead this person is on: asked for, offered, or booked and not yet over. */
export async function upcomingInterviewCountTx(tx: Tx, userId: string, now: Date = new Date()): Promise<number> {
  const rows = await tx
    .select({ status: schema.interview.status, startsAt: schema.interview.startsAt, lengthMinutes: schema.interview.lengthMinutes })
    .from(schema.interview)
    .innerJoin(schema.interviewInterviewer, eq(schema.interviewInterviewer.interviewId, schema.interview.id))
    .where(and(eq(schema.interviewInterviewer.userId, userId), ne(schema.interview.status, "cancelled")));
  return rows.filter((r) => r.status !== "scheduled" || (r.startsAt !== null && r.startsAt.getTime() + r.lengthMinutes * 60_000 > now.getTime())).length;
}
