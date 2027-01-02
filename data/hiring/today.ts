import { and, desc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { message, messageReply } from "@/data/comms/schema";
import { user } from "@/data/core/schema";
import type { Tx } from "@/data/platform/db";
import * as schema from "./schema";
import type { Stage } from "./setup-definition";
import { addDays, churchWallClock, wallToUtc } from "./slots";

/**
 * Today (story 18.1): what is waiting on a person, as one row per candidate.
 * The merge, the order and "Later" are pure; the reads here are the few the
 * other modules don't already have. "Later" (`today_later`) hides a line for one
 * user until the next morning, sooner when something new happens on it. It
 * changes nothing about the candidate.
 */

/** In order of urgency: the first line of a row is its most urgent. */
export const todayKinds = [
  "answer_needed",
  "time_requested",
  "new_reply",
  "times_dont_work",
  "not_told",
  "message_bounced",
  "message_failed",
  "message_held",
  "calendar_change",
  "vote_waiting",
  "time_not_picked",
  "step_returned",
  "calendar_reconnect",
  "scorecard_owed",
  "note_owed",
  "mention",
  "quick_word",
  "task_due",
  "post_take_down",
] as const;
export type TodayKind = (typeof todayKinds)[number];

export type TodayAction =
  | { act: "confirm"; interviewId: string }
  | { act: "answer"; interviewId: string }
  | { act: "offer_times"; interviewId: string; title: string; label: string }
  | { act: "message"; label: string; decision: "declined" | "withdrew" | "hired" | null }
  | { act: "note" }
  | { act: "move"; stage: Stage; stageText: string; reason: string }
  | { act: "hire"; stageText: string; reason: string }
  | { act: "dismiss"; interviewId: string }
  | { act: "link"; label: string; href: string; prefetch?: false };

/** One thing waiting, before rows are merged. */
export type TodayLine = {
  kind: TodayKind;
  /** The application, job post or (own calendar) user it is about: what "Later" records. */
  subjectId: string;
  /** When it happened; something newer than a "Later" brings the line back. Null when there is no such time. */
  since: Date | null;
  sentence: string;
  detail: string;
  actions: TodayAction[];
};

export type TodayPerson = { applicationId: string; roleId: string; name: string };

export type TodayRow = {
  key: string;
  person: TodayPerson | null;
  /** The viewer leads or is on the team of this role. */
  mine: boolean;
  lines: (Omit<TodayLine, "since"> & { since: string | null })[];
};

/** `item` is what `subjectId` names: an application, a job post or the user. */
export type RowInput = TodayLine & { person: TodayPerson | null; mine: boolean };

const rank = (k: TodayKind) => todayKinds.indexOf(k);
const time = (d: Date | null) => d?.getTime() ?? 0;

/** One row per candidate (or per post), own roles first, then the most urgent, then the newest. */
export function todayRows(inputs: readonly RowInput[]): TodayRow[] {
  const rows = new Map<string, RowInput[]>();
  for (const i of inputs) {
    const key = i.person ? i.person.applicationId : `${i.kind}:${i.subjectId}`;
    rows.set(key, [...(rows.get(key) ?? []), i]);
  }
  return [...rows]
    .map(([key, lines]) => ({ key, lines: [...lines].sort((a, b) => rank(a.kind) - rank(b.kind) || time(b.since) - time(a.since)) }))
    .sort((a, b) => {
      const [x, y] = [a.lines[0], b.lines[0]];
      return Number(y.mine) - Number(x.mine) || rank(x.kind) - rank(y.kind) || Math.max(...b.lines.map((l) => time(l.since))) - Math.max(...a.lines.map((l) => time(l.since))) || a.key.localeCompare(b.key);
    })
    .map(({ key, lines }) => ({
      key,
      person: lines[0].person,
      mine: lines[0].mine,
      lines: lines.map((l) => ({ kind: l.kind, subjectId: l.subjectId, sentence: l.sentence, detail: l.detail, actions: l.actions, since: l.since?.toISOString() ?? null })),
    }));
}

export type LaterRecord = { kind: string; subjectId: string; hiddenAt: Date; until: Date };

/** Hidden while its "Later" lasts and nothing newer has happened on it. */
export function isHidden(line: Pick<TodayLine, "kind" | "subjectId" | "since">, records: readonly LaterRecord[], now: Date): boolean {
  return records.some(
    (r) => r.kind === line.kind && r.subjectId === line.subjectId && r.until.getTime() > now.getTime() && (!line.since || line.since.getTime() <= r.hiddenAt.getTime()),
  );
}

/** A row goes only when every line on it is hidden, so a new kind of thing brings the whole row back. */
export function visibleInputs(inputs: readonly RowInput[], records: readonly LaterRecord[], now: Date): RowInput[] {
  const rowKey = (i: RowInput) => i.person?.applicationId ?? `${i.kind}:${i.subjectId}`;
  const shown = new Set(inputs.filter((i) => !isHidden(i, records, now)).map(rowKey));
  return inputs.filter((i) => shown.has(rowKey(i)));
}

/** "The next morning" is 5:00 in church time: later today when it is still night, otherwise tomorrow. */
const MORNING_MINUTES = 5 * 60;

export function nextMorning(now: Date): Date {
  const wall = churchWallClock(now);
  const date = wall.minutes < MORNING_MINUTES ? wall.date : addDays(wall.date, 1);
  return wallToUtc(date, MORNING_MINUTES)!;
}

export async function laterRecordsTx(tx: Tx, userId: string, now: Date): Promise<LaterRecord[]> {
  return tx
    .select({ kind: schema.todayLater.kind, subjectId: schema.todayLater.subjectId, hiddenAt: schema.todayLater.hiddenAt, until: schema.todayLater.until })
    .from(schema.todayLater)
    .where(and(eq(schema.todayLater.userId, userId), gt(schema.todayLater.until, now)));
}

export async function setLaterTx(tx: Tx, userId: string, subjectId: string, applicationId: string | null, kinds: readonly TodayKind[], now: Date): Promise<void> {
  const until = nextMorning(now);
  await tx
    .insert(schema.todayLater)
    .values(kinds.map((kind) => ({ userId, kind, subjectId, applicationId, hiddenAt: now, until })))
    .onConflictDoUpdate({ target: [schema.todayLater.userId, schema.todayLater.kind, schema.todayLater.subjectId], set: { hiddenAt: now, until } });
}

export async function undoLaterTx(tx: Tx, userId: string, subjectId: string, kinds: readonly TodayKind[]): Promise<void> {
  await tx
    .delete(schema.todayLater)
    .where(and(eq(schema.todayLater.userId, userId), eq(schema.todayLater.subjectId, subjectId), inArray(schema.todayLater.kind, [...kinds])));
}

export type TimeInterview = {
  interviewId: string;
  applicationId: string;
  status: "offered" | "requested";
  title: string;
  typeName: string | null;
  lengthMinutes: number;
  offeredAt: Date | null;
  noneWorkAt: Date | null;
  requestedAt: Date | null;
  requestedStartsAt: Date | null;
  interviewerIds: string[];
};

/** The offered and requested interviews of these applications, oldest offer first, in one query. */
export async function timeInterviewsTx(tx: Tx, applicationIds: readonly string[]): Promise<TimeInterview[]> {
  if (applicationIds.length === 0) return [];
  const rows = await tx
    .select({
      interviewId: schema.interview.id,
      applicationId: schema.interview.applicationId,
      status: schema.interview.status,
      title: schema.interview.title,
      typeName: schema.interview.typeName,
      lengthMinutes: schema.interview.lengthMinutes,
      offeredAt: schema.interview.offeredAt,
      noneWorkAt: schema.interview.noneWorkAt,
      requestedAt: schema.interview.requestedAt,
      requestedStartsAt: schema.interview.requestedStartsAt,
      interviewerIds: sql<string[]>`array(select ${schema.interviewInterviewer.userId}::text from ${schema.interviewInterviewer} where ${schema.interviewInterviewer.interviewId} = ${schema.interview.id})`,
    })
    .from(schema.interview)
    .where(and(inArray(schema.interview.applicationId, [...applicationIds]), inArray(schema.interview.status, ["offered", "requested"])))
    .orderBy(schema.interview.offeredAt, schema.interview.id);
  return rows as TimeInterview[];
}

const unopenedReplies = (applicationIds: readonly string[]) => and(inArray(messageReply.applicationId, [...applicationIds]), isNull(messageReply.openedAt), sql`not ${messageReply.automatic}`);

/** Story 19.8: when the newest unopened reply of each application came in, with none of its words. */
export async function latestReplyTimesTx(tx: Tx, applicationIds: readonly string[]): Promise<Map<string, { at: Date; snippet: string }>> {
  if (applicationIds.length === 0) return new Map();
  const rows = await tx
    .selectDistinctOn([messageReply.applicationId], { applicationId: messageReply.applicationId, at: messageReply.receivedAt })
    .from(messageReply)
    .where(unopenedReplies(applicationIds))
    .orderBy(messageReply.applicationId, desc(messageReply.receivedAt));
  return new Map(rows.map((r) => [r.applicationId, { at: r.at, snippet: "" }]));
}

/** The newest unopened reply of each application, its first words only. */
export async function latestRepliesTx(tx: Tx, applicationIds: readonly string[]): Promise<Map<string, { at: Date; snippet: string }>> {
  if (applicationIds.length === 0) return new Map();
  const rows = await tx
    .selectDistinctOn([messageReply.applicationId], { applicationId: messageReply.applicationId, at: messageReply.receivedAt, body: sql<string>`left(${messageReply.body}, 200)` })
    .from(messageReply)
    .where(unopenedReplies(applicationIds))
    .orderBy(messageReply.applicationId, desc(messageReply.receivedAt));
  return new Map(rows.map((r) => [r.applicationId, { at: r.at, snippet: snippet(r.body) }]));
}

/** When each application's latest bounce was reported, its latest message failed, and its latest held message was due, so a new one ends a "Later". */
export async function messageTroubleTimesTx(tx: Tx, applicationIds: readonly string[]): Promise<Map<string, { bounced: Date | null; held: Date | null; failed: Date | null }>> {
  if (applicationIds.length === 0) return new Map();
  const rows = await tx
    .select({
      applicationId: message.applicationId,
      bounced: sql<Date | null>`max(${message.deliveryAt}) filter (where ${message.delivery} = 'bounced')`.mapWith(message.deliveryAt),
      held: sql<Date | null>`max(${message.scheduledFor}) filter (where ${message.heldReason} is not null)`.mapWith(message.scheduledFor),
      failed: sql<Date | null>`max(${message.updatedAt}) filter (where ${message.status} in ('failed', 'sending'))`.mapWith(message.updatedAt),
    })
    .from(message)
    .where(inArray(message.applicationId, [...applicationIds]))
    .groupBy(message.applicationId);
  return new Map(rows.map((r) => [r.applicationId as string, { bounced: r.bounced, held: r.held, failed: r.failed }]));
}

export function snippet(body: string): string {
  const line = body.replace(/\s+/g, " ").trim();
  return line.length > 80 ? `${line.slice(0, 77).trimEnd()}…` : line;
}

export type InterviewerName = { interviewId: string; userId: string; name: string };

export async function interviewerNamesTx(tx: Tx, interviewIds: readonly string[]): Promise<InterviewerName[]> {
  if (interviewIds.length === 0) return [];
  return tx
    .select({ interviewId: schema.interviewInterviewer.interviewId, userId: schema.interviewInterviewer.userId, name: user.name })
    .from(schema.interviewInterviewer)
    .innerJoin(user, eq(user.id, schema.interviewInterviewer.userId))
    .where(inArray(schema.interviewInterviewer.interviewId, [...interviewIds]))
    .orderBy(user.name, user.id);
}

/** The roles the viewer leads or is on the team of, and each given role's current stages. */
export async function myRoleIdsTx(tx: Tx, userId: string): Promise<Set<string>> {
  const rows = await tx
    .select({ id: schema.role.id })
    .from(schema.role)
    .where(
      sql`${schema.role.hiringLeadId} = ${userId}::uuid or exists (select 1 from ${schema.roleTeamMember} where ${schema.roleTeamMember.roleId} = ${schema.role.id} and ${schema.roleTeamMember.userId} = ${userId}::uuid)`,
    );
  return new Set(rows.map((r) => r.id));
}

export async function currentStagesTx(tx: Tx, roleIds: readonly string[]): Promise<Map<string, Stage[]>> {
  if (roleIds.length === 0) return new Map();
  const rows = await tx
    .selectDistinctOn([schema.roleSetupVersion.roleId], { roleId: schema.roleSetupVersion.roleId, definition: schema.roleSetupVersion.definition })
    .from(schema.roleSetupVersion)
    .where(inArray(schema.roleSetupVersion.roleId, [...roleIds]))
    .orderBy(schema.roleSetupVersion.roleId, desc(schema.roleSetupVersion.version));
  return new Map(rows.map((r) => [r.roleId, r.definition.stages]));
}
