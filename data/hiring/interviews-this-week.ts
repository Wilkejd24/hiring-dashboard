// The interviews booked in the coming week.

import { and, asc, eq, gte, isNotNull, isNull, lte, sql } from "drizzle-orm";
import { person } from "@/data/core/schema";
import type { Tx } from "@/data/platform/db";
import * as schema from "./schema";
import { DAY_MS } from "./notes-to-write";

/** Story 14.4 (E14-REQ-30): one interview in the coming week. */
export type InterviewThisWeek = {
  interviewId: string;
  applicationId: string;
  roleId: string;
  roleTitle: string;
  name: string;
  title: string;
  /** The interview type's name when it was booked (a snapshot), or null. */
  typeName: string | null;
  startsAt: Date;
  lengthMinutes: number;
  placeKind: "meet" | "in_person" | "phone" | "video";
  place: string | null;
  meetUrl: string | null;
};

/**
 * E14-REQ-30: Scheduled interviews starting from `now` to 7 days ahead, soonest first. Archived
 * people are left out. When `all` is false only the interviews the user is an interviewer on (INV-1).
 */
export async function interviewsThisWeekTx(tx: Tx, userId: string, all: boolean, now: Date, from: Date = now): Promise<InterviewThisWeek[]> {
  const mine = all
    ? undefined
    : sql`exists (select 1 from ${schema.interviewInterviewer} where ${schema.interviewInterviewer.interviewId} = ${schema.interview.id} and ${schema.interviewInterviewer.userId} = ${userId}::uuid)`;
  const rows = await tx
    .select({
      interviewId: schema.interview.id,
      applicationId: schema.application.id,
      roleId: schema.role.id,
      roleTitle: schema.role.title,
      name: person.name,
      title: schema.interview.title,
      typeName: schema.interview.typeName,
      startsAt: schema.interview.startsAt,
      lengthMinutes: schema.interview.lengthMinutes,
      placeKind: schema.interview.placeKind,
      place: schema.interview.place,
      meetUrl: schema.interview.meetUrl,
    })
    .from(schema.interview)
    .innerJoin(schema.application, eq(schema.application.id, schema.interview.applicationId))
    .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId))
    .innerJoin(person, eq(person.id, schema.application.personId))
    .where(
      and(
        eq(schema.interview.status, "scheduled"),
        isNotNull(schema.interview.startsAt),
        gte(schema.interview.startsAt, from),
        lte(schema.interview.startsAt, new Date(now.getTime() + 7 * DAY_MS)),
        isNull(person.archivedAt),
        isNull(schema.application.outcome),
        mine,
      ),
    )
    .orderBy(asc(schema.interview.startsAt), asc(schema.interview.id));
  return rows.flatMap((r) => (r.startsAt ? [{ ...r, startsAt: r.startsAt }] : []));
}
