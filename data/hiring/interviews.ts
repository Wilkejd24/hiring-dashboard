import { templateScorecardItemsTx } from "./scorecards";
import { and, eq, ne, sql } from "drizzle-orm";
import { person } from "@/data/core/schema";
import type { Tx } from "@/data/platform/db";
import { applicationIdSchema } from "./candidates";
import * as schema from "./schema";
import type { InterviewInput, InterviewVia } from "./interview-input";

/**
 * Epic 14, story 14.2 (E14-REQ-10..19): an application's interviews. Input
 * checks and the reads and writes inside one transaction; the Google and email
 * calls are orchestrated in `data/access/interviews.ts`. Times are UTC in the
 * database and church time on screen (D14-9).
 */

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

/** Story 19.1: how many interviews still ahead this person is on: asked for, offered, or booked and not yet over. */
export async function upcomingInterviewCountTx(tx: Tx, userId: string, now: Date = new Date()): Promise<number> {
  const rows = await tx
    .select({ status: schema.interview.status, startsAt: schema.interview.startsAt, lengthMinutes: schema.interview.lengthMinutes })
    .from(schema.interview)
    .innerJoin(schema.interviewInterviewer, eq(schema.interviewInterviewer.interviewId, schema.interview.id))
    .where(and(eq(schema.interviewInterviewer.userId, userId), ne(schema.interview.status, "cancelled")));
  return rows.filter((r) => r.status !== "scheduled" || (r.startsAt !== null && r.startsAt.getTime() + r.lengthMinutes * 60_000 > now.getTime())).length;
}
