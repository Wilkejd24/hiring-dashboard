import { and, asc, eq, gte, inArray, isNotNull, isNull, lte, max, or, sql } from "drizzle-orm";
import { person } from "@/src/core/schema";
import type { Tx } from "@/src/platform/db";
import * as schema from "./schema";
import type { SetupDefinition } from "./setup-definition";
import { STAGE_REMOVED_REASON } from "./stage-removal";
import type { ApplicationOutcome, ApplicationRating } from "./model"; import type { CurrentVotes } from "./vote-model";
import { addDays } from "./start-date";
import { isListed, type RoleStatus } from "./model";
import { boardByKey } from "./job-boards";
import type { Stage } from "./setup-definition";

/**
 * Needs you (story 7.5, E07-REQ-59..68): one read-only rule set that says which
 * open or just-decided applications need the hiring manager, and why. The rules
 * are pure (`needsYouReasons`); `needsYouFactsTx` reads the facts they use.
 * Nothing here writes, and the rating is never used to order or choose rows
 * (E07-REQ-66): it is read only to say whether one has been given.
 */

export const needsYouKeys = ["new", "no_reply", "step_returned", "vote_waiting", "not_told", "message_bounced", "time_not_picked", "times_dont_work", "time_requested", "message_held", "new_reply"] as const;
export type NeedsYouKey = (typeof needsYouKeys)[number];

/** Where a reason's one action leads (story 6 turns these into links). */
export type NeedsYouAction = "profile" | "activity" | "message" | "overview" | "move" | "batch";

export type NeedsYouReason = { key: NeedsYouKey; label: string; action: NeedsYouAction };

export const NEEDS_YOU: Record<NeedsYouKey, { label: string; action: NeedsYouAction }> = {
  new: { label: "New", action: "profile" },
  no_reply: { label: "No reply", action: "message" },
  step_returned: { label: "Step returned", action: "overview" },
  vote_waiting: { label: "Next step waiting", action: "move" },
  not_told: { label: "Not told", action: "batch" },
  // Story 9.5 (E09-REQ-21): the profile shows "Bounced: check the address" on the message.
  message_bounced: { label: "Message bounced", action: "profile" },
  // Epic 14, story 14.5 (E14-REQ-45): times were offered and the candidate has not picked, or said none work.
  time_not_picked: { label: "Time not picked", action: "profile" },
  times_dont_work: { label: "Times don't work", action: "profile" },
  // A candidate asked for a time; nothing is booked until staff confirm (the hiring manager checks every calendar by hand).
  time_requested: { label: "Confirm interview time", action: "profile" },
  // Epic 16: a send-later message the dashboard held back; a candidate's emailed reply nobody has opened.
  message_held: { label: "Message held", action: "activity" },
  new_reply: { label: "New reply", action: "activity" },
};

/** The stage a Recommended committee vote offers to move to (E03-REQ-47), matched by name. */
export const OFFERED_STAGE_NAME = "consistory vote";

/** What the rules read about one application. */
export type NeedsYouFacts = {
  outcome: ApplicationOutcome | null;
  /** The application's position in the role's current stages, 0 first; -1 when the role no longer has its stage. */
  stageIndex: number;
  stageCount: number;
  /** Position of the offered stage (Consistory vote) in the role's current stages, or -1 when it has none. */
  offeredIndex: number;
  rating: ApplicationRating | null;
  hasNote: boolean;
  /** The 14-day no-contact flag (E05-REQ-26). */
  noContact: boolean;
  /** When a candidate step was last completed. */
  lastStepCompletedAt: Date | null;
  /** The newest history entry by a staff user, or the application's creation when there is none. */
  lastStaffActionAt: Date;
  votes: CurrentVotes | undefined;
  /** E05-REQ-32: a decision message is still owed. */
  notTold: boolean;
  /** Story 9.5 (E09-REQ-21): the newest message sent to the candidate bounced. */
  bounced?: boolean;
  /** Story 14.5 (E14-REQ-45): an Offered interview nobody picked within 2 business days (and no "none work" answer). */
  timeNotPicked?: boolean;
  /** Story 14.5 (E14-REQ-45): an Offered interview the candidate said none of the times work for. */
  timesDontWork?: boolean;
  /** Story 14.5: a candidate requested a time and staff have not confirmed it. */
  timeRequested?: boolean;
  /** Epic 16, story 9: a send-later message was held back and not cancelled, rescheduled or sent since. */
  messageHeld?: boolean;
  /** Epic 16, story 3: a candidate's reply nobody has opened. */
  newReply?: boolean;
};

/** E07-REQ-59..65: the application's reasons, in a fixed order. Archived applications are never passed in (E07-REQ-65). */
export function needsYouReasons(f: NeedsYouFacts): NeedsYouReason[] {
  const keys: NeedsYouKey[] = [];
  const open = f.outcome === null;
  if (open && f.stageIndex === 0 && f.rating === null && !f.hasNote) keys.push("new");
  if (open && f.noContact) keys.push("no_reply");
  if (open && f.lastStepCompletedAt && f.lastStepCompletedAt.getTime() > f.lastStaffActionAt.getTime()) keys.push("step_returned");
  if (open) {
    const recommendedBeforeOffer =
      f.votes?.committee?.outcome === "recommended" && !f.votes.consistory && f.offeredIndex >= 0 && f.stageIndex >= 0 && f.stageIndex < f.offeredIndex;
    const approvedNoOutcome = f.votes?.consistory?.outcome === "approved";
    if (recommendedBeforeOffer || approvedNoOutcome) keys.push("vote_waiting");
  }
  if (f.notTold) keys.push("not_told");
  if (open && f.bounced) keys.push("message_bounced");
  if (open && f.timeRequested) keys.push("time_requested");
  if (open && f.timeNotPicked) keys.push("time_not_picked");
  if (open && f.timesDontWork) keys.push("times_dont_work");
  // Shown whatever the outcome: a held decision message and a reply after a decision still need a person.
  if (f.messageHeld) keys.push("message_held");
  if (f.newReply) keys.push("new_reply");
  return keys.map((key) => ({ key, ...NEEDS_YOU[key] }));
}

/**
 * AD-5 (amended 2026-12-22): stages belong to the role, so these join its newest setup version, not the application's
 * own. A removal move (`STAGE_REMOVED_REASON`) is the role changing, not staff acting on the person.
 */
const currentSetup = () =>
  and(
    eq(schema.roleSetupVersion.roleId, schema.application.roleId),
    sql`${schema.roleSetupVersion.version} = (select max(v.version) from ${schema.roleSetupVersion} v where v.role_id = ${schema.application.roleId})`,
  );
const notStageRemoval = () =>
  or(isNull(schema.applicationHistory.reason), sql`${schema.applicationHistory.reason} not like ${`${STAGE_REMOVED_REASON}%`}`);

/** The facts that come from the hiring tables, by application id. The caller adds the contact and decision facts. */
export type HiringFacts = Pick<
  NeedsYouFacts,
  "stageIndex" | "stageCount" | "offeredIndex" | "hasNote" | "lastStepCompletedAt" | "lastStaffActionAt"
> & {
  /** The offered stage (Consistory vote) in the role's current stages, for the move Today offers. */
  offeredStage: Stage | null;
};

/**
 * Reads, for the given applications of one role or several, the facts the rules need.
 * "Staff" is any history entry with an actor: applicant actions are written
 * with no actor (a step the candidate completes is not a staff action).
 */
export async function needsYouFactsTx(tx: Tx, roleId: string | readonly string[], applicationIds: string[]): Promise<Map<string, HiringFacts>> {
  const result = new Map<string, HiringFacts>();
  const roleIds = typeof roleId === "string" ? [roleId] : [...roleId];
  if (applicationIds.length === 0 || roleIds.length === 0) return result;
  const apps = await tx
    .select({
      id: schema.application.id,
      stageId: schema.application.stageId,
      createdAt: schema.application.createdAt,
      definition: schema.roleSetupVersion.definition,
    })
    .from(schema.application)
    .innerJoin(schema.roleSetupVersion, currentSetup())
    .where(and(inArray(schema.application.roleId, roleIds), inArray(schema.application.id, applicationIds)));
  const ids = apps.map((a) => a.id);
  if (ids.length === 0) return result;
  // One after the other: a transaction is one connection.
  const notes = await tx
    .selectDistinct({ applicationId: schema.note.applicationId })
    .from(schema.note)
    .where(inArray(schema.note.applicationId, ids));
  const staff = await tx
    .select({ applicationId: schema.applicationHistory.applicationId, at: max(schema.applicationHistory.occurredAt) })
    .from(schema.applicationHistory)
    .where(and(inArray(schema.applicationHistory.applicationId, ids), isNotNull(schema.applicationHistory.actorUserId), notStageRemoval()))
    .groupBy(schema.applicationHistory.applicationId);
  const steps = await tx
    .select({ applicationId: schema.candidateStep.applicationId, at: max(schema.candidateStep.completedAt) })
    .from(schema.candidateStep)
    .where(and(inArray(schema.candidateStep.applicationId, ids), eq(schema.candidateStep.status, "completed")))
    .groupBy(schema.candidateStep.applicationId);
  const hasNote = new Set(notes.map((n) => n.applicationId));
  const staffAt = new Map(staff.map((s) => [s.applicationId, s.at]));
  const stepAt = new Map(steps.map((s) => [s.applicationId, s.at]));
  for (const a of apps) {
    const stages = a.definition.stages;
    result.set(a.id, {
      stageIndex: stages.findIndex((s) => s.id === a.stageId),
      stageCount: stages.length,
      offeredIndex: stages.findIndex((s) => s.name.trim().toLowerCase() === OFFERED_STAGE_NAME),
      offeredStage: stages.find((s) => s.name.trim().toLowerCase() === OFFERED_STAGE_NAME) ?? null,
      hasNote: hasNote.has(a.id),
      lastStepCompletedAt: stepAt.get(a.id) ?? null,
      lastStaffActionAt: staffAt.get(a.id) ?? a.createdAt,
    });
  }
  return result;
}


/** One application an interviewer still owes a note on (story 7.18). */
export type NoteToWrite = { applicationId: string; roleId: string; roleTitle: string; name: string; stageName: string; /** When the interview this is owed after ended, or null. */ interviewEndedAt: Date | null };

/** Story 14.4 (E14-REQ-32): an interview that ended up to this long ago still asks its interviewers for a note. */
export const INTERVIEW_NOTE_DAYS = 14;
const DAY_MS = 86_400_000;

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

/** Story 8.7 (E08-REQ-47, 48): one hire whose onboarding is not Ready. */
export type OnboardingNeedsYou = {
  applicationId: string;
  roleId: string;
  roleTitle: string;
  name: string;
  startDate: string;
  /** The start date has passed. */
  started: boolean;
  /** Open tasks (any assignee) due within 7 days or overdue: "N tasks due this week". */
  dueThisWeek: number;
  /** Of those, the staff tasks assigned to this user or to the hiring manager role: "Onboarding task due" (E08-REQ-47). */
  mine: number;
};

/** A task that is this person's to do, as their "Needs you today" row counts it. */
export const isMyTask = (t: { assigneeKind: string; assigneeUserId: string | null }, userId: string) => t.assigneeKind === "hiring_manager" || (t.assigneeKind === "user" && t.assigneeUserId === userId);

/**
 * E08-REQ-47, 48: the active onboardings that are not Ready (an Open task due on or before the start date), soonest
 * start first, with how many Open tasks fall due within 7 days of `today` (church date) or are overdue. Archived
 * people are left out; the role's status does not matter (E08-REQ-55, 56). Reads only; nothing here uses a rating.
 */
export async function onboardingNeedsYouTx(tx: Tx, userId: string, today: string): Promise<OnboardingNeedsYou[]> {
  const onboardings = await tx
    .select({
      id: schema.onboarding.id,
      applicationId: schema.onboarding.applicationId,
      startDate: schema.onboarding.startDate,
      roleId: schema.role.id,
      roleTitle: schema.role.title,
      name: person.name,
    })
    .from(schema.onboarding)
    .innerJoin(schema.application, eq(schema.application.id, schema.onboarding.applicationId))
    .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId))
    .innerJoin(person, eq(person.id, schema.application.personId))
    .where(and(eq(schema.onboarding.status, "active"), eq(schema.application.outcome, "hired"), isNull(person.archivedAt)))
    .orderBy(asc(schema.onboarding.startDate), asc(schema.onboarding.id));
  if (onboardings.length === 0) return [];
  const tasks = await tx
    .select({
      onboardingId: schema.onboardingTask.onboardingId,
      dueDate: schema.onboardingTask.dueDate,
      assigneeKind: schema.onboardingTask.assigneeKind,
      assigneeUserId: schema.onboardingTask.assigneeUserId,
    })
    .from(schema.onboardingTask)
    .where(and(eq(schema.onboardingTask.state, "open"), inArray(schema.onboardingTask.onboardingId, onboardings.map((o) => o.id))));
  const weekEnd = addDays(today, 7);
  const rows: OnboardingNeedsYou[] = [];
  for (const o of onboardings) {
    const open = tasks.filter((t) => t.onboardingId === o.id);
    if (!open.some((t) => t.dueDate <= o.startDate)) continue; // Ready
    const week = open.filter((t) => t.dueDate <= weekEnd);
    const mine = week.filter((t) => isMyTask(t, userId));
    rows.push({ applicationId: o.applicationId, roleId: o.roleId, roleTitle: o.roleTitle, name: o.name, startDate: o.startDate, started: o.startDate < today, dueThisWeek: week.length, mine: mine.length });
  }
  return rows;
}

/** Story 13.4 (E13-REQ-35): a posted job that needs a person to act on a board. */
export type JobPostReminder = {
  postId: string;
  roleId: string;
  roleTitle: string;
  boardName: string;
  kind: "take_down" | "ending_soon";
  /** The post's end date, when it has one (shown as "Ends <Mon D>"). */
  endsOn: string | null;
};
export type JobPostFacts = { id: string; roleId: string; boardKey: string; boardName: string | null; endsOn: string | null; takenDownOn: string | null };
export type JobPostRoleFacts = { id: string; title: string; status: string; takesApplications: boolean; applyBy?: string | null };

/**
 * E13-REQ-35: Take down: a post not taken down, whose end date is empty or today
 * or later, while its role is not listed (Filled, Closed, On hold, past its
 * apply-by date, or online applications off). Ending soon: not taken down, end
 * date from today to today + 3 days, role listed. Take down rows come first.
 */
export function jobPostReminders(posts: readonly JobPostFacts[], roles: readonly JobPostRoleFacts[], today: string, boardNameOf: (p: JobPostFacts) => string = (p) => p.boardName ?? boardByKey(p.boardKey)?.name ?? p.boardKey): JobPostReminder[] {
  const byId = new Map(roles.map((r) => [r.id, r]));
  const soon = addDays(today, 3);
  const out: JobPostReminder[] = [];
  for (const p of posts) {
    const r = byId.get(p.roleId);
    if (!r || p.takenDownOn) continue;
    const listed = isListed({ ...r, status: r.status as RoleStatus }, today);
    const base = { postId: p.id, roleId: r.id, roleTitle: r.title, boardName: boardNameOf(p), endsOn: p.endsOn };
    if (!listed && (p.endsOn === null || p.endsOn >= today)) out.push({ ...base, kind: "take_down" });
    else if (listed && p.endsOn !== null && p.endsOn >= today && p.endsOn <= soon) out.push({ ...base, kind: "ending_soon" });
  }
  return out.sort((a, b) => (a.kind === b.kind ? (a.endsOn ?? "9999").localeCompare(b.endsOn ?? "9999") : a.kind === "take_down" ? -1 : 1));
}

/** E13-REQ-35: the reminders from the database. Role data only; no applicant data. */
export async function jobPostsNeedsYouTx(tx: Tx, today: string): Promise<JobPostReminder[]> {
  const posts = await tx
    .select({
      id: schema.jobBoardPost.id,
      roleId: schema.jobBoardPost.roleId,
      boardKey: schema.jobBoardPost.boardKey,
      boardName: schema.jobBoardPost.boardName,
      endsOn: schema.jobBoardPost.endsOn,
      takenDownOn: schema.jobBoardPost.takenDownOn,
    })
    .from(schema.jobBoardPost)
    .where(isNull(schema.jobBoardPost.takenDownOn));
  if (posts.length === 0) return [];
  const roles = await tx
    .select({ id: schema.role.id, title: schema.role.title, status: schema.role.status, takesApplications: schema.role.takesApplications, applyBy: schema.role.applyBy })
    .from(schema.role)
    .where(inArray(schema.role.id, [...new Set(posts.map((p) => p.roleId))]));
  return jobPostReminders(posts, roles, today, (p) => p.boardName ?? boardByKey(p.boardKey)?.name ?? p.boardKey);
}
