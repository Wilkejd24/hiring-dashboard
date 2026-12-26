// The applications a person still owes a note on.

import { and, asc, eq, inArray, isNotNull, isNull, max, or, sql } from "drizzle-orm";
import { person } from "@/data/core/schema";
import type { Tx } from "@/data/platform/db";
import * as schema from "./schema";
import type { SetupDefinition } from "./setup-definition";
import { currentSetup, notStageRemoval } from "./needs-you-setup";

/** One application an interviewer still owes a note on (story 7.18). */
export type NoteToWrite = { applicationId: string; roleId: string; roleTitle: string; name: string; stageName: string; /** When the interview this is owed after ended, or null. */ interviewEndedAt: Date | null };

/** Story 14.4 (E14-REQ-32): an interview that ended up to this long ago still asks its interviewers for a note. */
export const INTERVIEW_NOTE_DAYS = 14;
export const DAY_MS = 86_400_000;

/**
 * Story 7.18 (E07-REQ-92): the user's notes to write. Open, unarchived
 * applications of Open and On hold roles that are past their first stage (in
 * the role's stages) and on which this user wrote no note since the
 * current stage began: the newest stage change, or the application's creation.
 * Story 14.4 (E14-REQ-32): also an open, unarchived application, whatever its
 * stage or role status, on which the user was an interviewer of a Scheduled
 * interview that ended in the last 14 days and wrote no note since it ended.
 * An application is listed once. Reads existing tables only; the rating plays no part.
 */
export async function notesToWriteTx(tx: Tx, userId: string, now: Date = new Date(), opts: { interviewOnly?: boolean } = {}): Promise<NoteToWrite[]> {
  // E14-REQ-32: the end of each application's newest interview of the user's that ended in the window.
  const ended = sql<Date>`${schema.interview.startsAt} + ${schema.interview.lengthMinutes} * interval '1 minute'`;
  const interviewRows = await tx
    .select({ applicationId: schema.interview.applicationId, endedAt: max(ended) })
    .from(schema.interview)
    .innerJoin(schema.interviewInterviewer, eq(schema.interviewInterviewer.interviewId, schema.interview.id))
    .where(
      and(
        eq(schema.interviewInterviewer.userId, userId),
        eq(schema.interview.status, "scheduled"),
        isNotNull(schema.interview.startsAt),
        sql`${ended} <= ${now.toISOString()}::timestamptz`,
        sql`${ended} > ${new Date(now.getTime() - INTERVIEW_NOTE_DAYS * DAY_MS).toISOString()}::timestamptz`,
      ),
    )
    .groupBy(schema.interview.applicationId);
  // `max` of an expression comes back as text from the driver: read it as a date.
  const interviewEnd = new Map(interviewRows.filter((r) => r.endedAt !== null).map((r) => [r.applicationId, new Date(r.endedAt as unknown as string | Date)]));
  const apps = await tx
    .select({
      id: schema.application.id,
      roleId: schema.role.id,
      roleTitle: schema.role.title,
      roleStatus: schema.role.status,
      name: person.name,
      stageId: schema.application.stageId,
      createdAt: schema.application.createdAt,
      definition: schema.roleSetupVersion.definition,
      // For someone left in a removed stage: the newest setup that still had it.
      lastHad: sql<SetupDefinition | null>`(select v.definition from ${schema.roleSetupVersion} v where v.role_id = ${schema.application.roleId} and v.definition->'stages' @> jsonb_build_array(jsonb_build_object('id', ${schema.application.stageId}::text)) order by v.version desc limit 1)`,
    })
    .from(schema.application)
    .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId))
    .innerJoin(person, eq(person.id, schema.application.personId))
    .innerJoin(schema.roleSetupVersion, currentSetup())
    .where(
      and(
        isNull(schema.application.outcome),
        isNull(person.archivedAt),
        opts.interviewOnly
          ? interviewEnd.size > 0
            ? inArray(schema.application.id, [...interviewEnd.keys()])
            : sql`false`
          : or(inArray(schema.role.status, ["open", "on_hold"]), interviewEnd.size > 0 ? inArray(schema.application.id, [...interviewEnd.keys()]) : undefined),
      ),
    )
    .orderBy(asc(schema.role.title), asc(schema.application.createdAt), asc(schema.application.id));
  const stagesOf = (a: (typeof apps)[number]) => (a.definition.stages.some((s) => s.id === a.stageId) ? a.definition : (a.lastHad ?? a.definition)).stages;
  const pastFirst = (a: (typeof apps)[number]) => stagesOf(a).findIndex((s) => s.id === a.stageId) > 0;
  const live = (a: (typeof apps)[number]) => a.roleStatus === "open" || a.roleStatus === "on_hold";
  const candidates = apps.filter((a) => interviewEnd.has(a.id) || (live(a) && pastFirst(a)));
  if (candidates.length === 0) return [];
  const ids = candidates.map((a) => a.id);
  const began = await tx
    .select({ applicationId: schema.applicationHistory.applicationId, at: max(schema.applicationHistory.occurredAt) })
    .from(schema.applicationHistory)
    .where(and(inArray(schema.applicationHistory.applicationId, ids), eq(schema.applicationHistory.kind, "stage_changed"), notStageRemoval()))
    .groupBy(schema.applicationHistory.applicationId);
  const wrote = await tx
    .select({ applicationId: schema.note.applicationId, at: max(schema.note.createdAt) })
    .from(schema.note)
    // Epic 16 story 7: a reply to someone else's note is not the user's own note on the candidate.
    .where(and(inArray(schema.note.applicationId, ids), eq(schema.note.authorUserId, userId), isNull(schema.note.parentId)))
    .groupBy(schema.note.applicationId);
  const beganAt = new Map(began.map((b) => [b.applicationId, b.at]));
  const wroteAt = new Map(wrote.map((w) => [w.applicationId, w.at]));
  return candidates
    .filter((a) => {
      const lastNote = wroteAt.get(a.id);
      const stageStart = beganAt.get(a.id) ?? a.createdAt;
      const stageRule =
        !opts.interviewOnly &&
        live(a) &&
        pastFirst(a) &&
        (!lastNote || lastNote.getTime() < stageStart.getTime());
      const heldAt = interviewEnd.get(a.id);
      const interviewRule = heldAt !== undefined && (!lastNote || lastNote.getTime() < heldAt.getTime());
      return stageRule || interviewRule;
    })
    .map((a) => ({
      applicationId: a.id,
      roleId: a.roleId,
      roleTitle: a.roleTitle,
      name: a.name,
      stageName: stagesOf(a).find((s) => s.id === a.stageId)?.name ?? "",
      interviewEndedAt: interviewEnd.get(a.id) ?? null,
    }));
}
