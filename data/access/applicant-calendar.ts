// The interviews an applicant sees, and the calendar files they can download.

import { locationText } from "@/data/comms/interview-emails/event-words";
import { and, asc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { user } from "@/data/core/schema";
import { buildPublishIcs } from "@/data/comms/ics-publish";
import * as hiringSchema from "@/data/hiring/schema";
import { type Tx } from "@/data/platform/db";
import { firstDayIcs, welcomeViewTx } from "@/data/hiring/hire-page";
import { type Context, withApplicantAccess } from "./applicant-gate";
import { firstNameOf } from "@/data/core/first-name";

/**
 * Story 14.4 (E14-REQ-33): one interview the applicant sees. No address, event id or other
 * application's interview (INV-8); the interviewers are first names only.
 */
export type ApplicantInterview = {
  id: string;
  title: string;
  /** The interview type's name when it was booked, or null. */
  typeName: string | null;
  status: "scheduled" | "cancelled";
  startsAt: Date;
  lengthMinutes: number;
  placeKind: "meet" | "in_person" | "phone" | "video";
  place: string | null;
  meetUrl: string | null;
  interviewers: string[];
  note: string | null;
};

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * E14-REQ-33: each Scheduled interview of the application that has not ended and each one cancelled in
 * the last 7 days, soonest first. Read from `applicationId` only (the link's own).
 */
export async function applicantInterviewsTx(tx: Tx, applicationId: string, now: Date): Promise<ApplicantInterview[]> {
  const i = hiringSchema.interview;
  const rows = await tx
    .select({
      id: i.id,
      title: i.title,
      typeName: i.typeName,
      status: i.status,
      startsAt: i.startsAt,
      lengthMinutes: i.lengthMinutes,
      placeKind: i.placeKind,
      place: i.place,
      meetUrl: i.meetUrl,
      note: i.note,
      cancelledAt: i.cancelledAt,
    })
    .from(i)
    .innerJoin(hiringSchema.application, eq(hiringSchema.application.id, i.applicationId))
    .where(
      and(
        eq(i.applicationId, applicationId),
        isNull(hiringSchema.application.outcome),
        isNotNull(i.startsAt),
        // Parenthesised: the `or` must stay inside the application's own filter (INV-8).
        sql`((${i.status} = 'scheduled' and ${i.startsAt} + ${i.lengthMinutes} * interval '1 minute' > ${now.toISOString()}::timestamptz)
          or (${i.status} = 'cancelled' and ${i.cancelledAt} > ${new Date(now.getTime() - WEEK_MS).toISOString()}::timestamptz))`,
      ),
    )
    .orderBy(asc(i.startsAt), asc(i.id));
  if (rows.length === 0) return [];
  const people = await tx
    .select({ interviewId: hiringSchema.interviewInterviewer.interviewId, name: user.name })
    .from(hiringSchema.interviewInterviewer)
    .innerJoin(user, eq(user.id, hiringSchema.interviewInterviewer.userId))
    .where(inArray(hiringSchema.interviewInterviewer.interviewId, rows.map((r) => r.id)))
    .orderBy(asc(sql`lower(${user.name})`), asc(user.id));
  return rows.flatMap((r) =>
    r.startsAt && (r.status === "scheduled" || r.status === "cancelled")
      ? [
          {
            id: r.id,
            title: r.title,
            typeName: r.typeName,
            status: r.status,
            startsAt: r.startsAt,
            lengthMinutes: r.lengthMinutes,
            placeKind: r.placeKind,
            // Re-checked here: a video link must be https whatever wrote it.
            place: r.placeKind === "video" && !(r.place ?? "").startsWith("https://") ? null : r.place,
            meetUrl: r.meetUrl,
            interviewers: people.filter((p) => p.interviewId === r.id).map((p) => firstNameOf(p.name)).filter(Boolean),
            note: r.note,
          },
        ]
      : [],
  );
}

const INTERVIEW_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type InterviewIcs = { state: "ok"; filename: string; text: string } | { state: "not_found" } | { state: "refused" };

/**
 * E14-REQ-33: "Add to calendar". The `.ics` of one Scheduled interview of the cookie's application. The
 * interview must be the link's own application's and Scheduled (otherwise `not_found`); a link that no
 * longer works is `refused`. Recorded as `interview.ics_downloaded` (interview id, once an hour per link).
 */
export async function getInterviewIcs(token: string | null | undefined, interviewId: string, context: Context): Promise<InterviewIcs> {
  if (!token) return { state: "refused" };
  const now = context.now ?? new Date();
  const result = await withApplicantAccess<{ interviewId: string; text: string } | null>(
    token,
    { action: "interview.ics_downloaded", details: (r) => ({ interviewId: r.interviewId }), oncePerHourPerLink: true },
    async (tx, actor) => {
      if (!INTERVIEW_ID.test(interviewId)) return null;
      const i = hiringSchema.interview;
      const [row] = await tx
        .select({ id: i.id, title: i.title, startsAt: i.startsAt, lengthMinutes: i.lengthMinutes, placeKind: i.placeKind, place: i.place, meetUrl: i.meetUrl, note: i.note, icalUid: i.icalUid, sequence: i.sequence })
        .from(i)
        .innerJoin(hiringSchema.application, eq(hiringSchema.application.id, i.applicationId))
        .where(and(eq(i.id, interviewId), eq(i.applicationId, actor.applicationId), eq(i.status, "scheduled"), isNull(hiringSchema.application.outcome)));
      if (!row || !row.startsAt) return null;
      const text = buildPublishIcs({
        uid: row.icalUid ?? `${row.id}@interview.invalid`,
        sequence: row.sequence,
        stamp: now,
        start: row.startsAt,
        end: new Date(row.startsAt.getTime() + row.lengthMinutes * 60_000),
        summary: row.title,
        location: locationText(row),
        description: row.note,
      });
      return { interviewId: row.id, text };
    },
    context,
  );
  if (!result.ok) return { state: "refused" };
  if (!result.value) return { state: "not_found" };
  return { state: "ok", filename: "interview.ics", text: result.value.text };
}

export type FirstDayIcs = { state: "ok"; filename: string; text: string } | { state: "not_found" } | { state: "refused" };

/**
 * Story 20.1: "Add to my calendar". The first day of the cookie's own application, only while its welcome page is
 * open. Recorded as `first_day.ics_downloaded` (once an hour per link).
 */
export async function getFirstDayIcs(token: string | null | undefined, context: Context): Promise<FirstDayIcs> {
  if (!token) return { state: "refused" };
  const now = context.now ?? new Date();
  const result = await withApplicantAccess<{ text: string } | null>(
    token,
    { action: "first_day.ics_downloaded", oncePerHourPerLink: true },
    async (tx, actor) => {
      const view = await welcomeViewTx(tx, actor.applicationId);
      return view ? { text: firstDayIcs(view, now) } : null;
    },
    context,
  );
  if (!result.ok) return { state: "refused" };
  return result.value ? { state: "ok", filename: "first-day.ics", text: result.value.text } : { state: "not_found" };
}
