import { and, asc, eq, gte, isNull, lte, ne, notInArray, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { user } from "@/data/core/schema";
import type { Tx } from "@/data/platform/db";
import { waitsFor, type Part, type Person, type State } from "./model";
import { timeOff, timeOffSettings } from "./schema";

/** Reads of time off. None checks who is asking: callers reach them through `data/access/time-off.ts`. */

const approver = alias(user, "approver");
const answerer = alias(user, "answerer");

const approverFields = { id: approver.id, name: approver.name, active: approver.active };

/** Null until an admin has chosen. */
export async function readApprover(tx: Tx): Promise<Person | null> {
  const [row] = await tx.select(approverFields).from(timeOffSettings).innerJoin(approver, eq(approver.id, timeOffSettings.approverId));
  return row ?? null;
}

export type Row = {
  id: string;
  personId: string;
  name: string;
  first: string;
  last: string;
  part: Part;
  note: string;
  state: State;
  reason: string;
  answeredBy: string | null;
  answeredById: string | null;
  addedBy: string | null;
  replaces: string | null;
  answerSeenAt: Date | null;
  updatedAt: Date;
};

const rowFields = {
  id: timeOff.id,
  personId: timeOff.personId,
  name: user.name,
  first: timeOff.firstDay,
  last: timeOff.lastDay,
  part: timeOff.part,
  note: timeOff.note,
  state: timeOff.state,
  reason: timeOff.reason,
  answeredBy: answerer.name,
  answeredById: timeOff.answeredBy,
  addedBy: timeOff.addedBy,
  replaces: timeOff.replaces,
  answerSeenAt: timeOff.answerSeenAt,
  updatedAt: timeOff.updatedAt,
};

const canSignIn = sql`${timeOff.personId} in (select id from "user" where active)`;

/**
 * Who answers, and the time off that `where` picks, by day. One statement, for Home and the menu. Only of people who can
 * sign in, unless `people` says otherwise: a deactivated person's requests wait, unseen, and are there again if they
 * come back.
 */
async function readWith(tx: Tx, where: SQL, people: SQL = canSignIn): Promise<{ approver: Person; rows: Row[] } | null> {
  const found = await tx
    .select({ approver: approverFields, row: rowFields })
    .from(timeOffSettings)
    .innerJoin(approver, eq(approver.id, timeOffSettings.approverId))
    .leftJoin(timeOff, and(where, people))
    .leftJoin(user, eq(user.id, timeOff.personId))
    .leftJoin(answerer, eq(answerer.id, timeOff.answeredBy))
    .orderBy(asc(timeOff.firstDay), asc(timeOff.createdAt), asc(timeOff.id));
  if (!found[0]) return null;
  return { approver: found[0].approver, rows: found.flatMap(({ row }) => (row.id ? [row as Row] : [])) };
}

/**
 * For Home: what waits, every yes since `from`, the person's own answers not seen yet, and what they approved that has
 * been cancelled and not put away.
 */
export const readForHome = (tx: Tx, userId: string, from: string) =>
  readWith(
    tx,
    or(
      eq(timeOff.state, "asked"),
      and(eq(timeOff.state, "yes"), gte(timeOff.lastDay, from)),
      and(eq(timeOff.personId, userId), or(eq(timeOff.state, "yes"), eq(timeOff.state, "no")), isNull(timeOff.answerSeenAt)),
      and(eq(timeOff.state, "cancelled"), eq(timeOff.answeredBy, userId), isNull(timeOff.answerSeenAt)),
    )!,
  );

/**
 * For everyone's time off: what has a yes or waits on any day from `first` to `last`. Someone deactivated keeps the days
 * with a yes that have begun; nothing of theirs that is still to come or waiting is shown.
 */
export const readEveryone = (tx: Tx, today: string, first: string, last: string) =>
  readWith(
    tx,
    and(or(eq(timeOff.state, "asked"), eq(timeOff.state, "yes")), gte(timeOff.lastDay, first), lte(timeOff.firstDay, last))!,
    or(canSignIn, and(eq(timeOff.state, "yes"), lte(timeOff.firstDay, today)))!,
  );

/** Requests that wait for this person. */
export async function countWaitingFor(tx: Tx, userId: string): Promise<number> {
  const found = await readWith(tx, eq(timeOff.state, "asked"));
  return found ? found.rows.filter((r) => waitsFor(r.personId, found.approver)?.id === userId).length : 0;
}

/** Everyone else's yes on any of these days. What someone has only asked for is between them and who answers. */
export const readOthers = (tx: Tx, userId: string, first: string, last: string) =>
  readWith(tx, and(ne(timeOff.personId, userId), eq(timeOff.state, "yes"), gte(timeOff.lastDay, first), lte(timeOff.firstDay, last))!);

/** One person's own that touch a year, and whatever of theirs still waits. This year's has all that is ahead: in December, January too. */
export const readOwn = (tx: Tx, userId: string, today: string, year: string) =>
  readWith(tx, and(eq(timeOff.personId, userId), ne(timeOff.state, "cancelled"), or(eq(timeOff.state, "asked"), year === today.slice(0, 4) ? gte(timeOff.lastDay, today) : undefined, and(gte(timeOff.lastDay, `${year}-01-01`), lte(timeOff.firstDay, `${year}-12-31`))))!);

/** The person's own on these days that has a yes or waits for one. */
export async function readOwnBetween(tx: Tx, userId: string, first: string, last: string, except: string[]) {
  return tx
    .select({ first: timeOff.firstDay, last: timeOff.lastDay, part: timeOff.part, state: timeOff.state })
    .from(timeOff)
    .where(and(eq(timeOff.personId, userId), or(eq(timeOff.state, "asked"), eq(timeOff.state, "yes")), gte(timeOff.lastDay, first), lte(timeOff.firstDay, last), except.length > 0 ? notInArray(timeOff.id, except) : undefined))
    .orderBy(asc(timeOff.firstDay));
}

/** One person's asking, one at a time: two sends at once would each see that the days are free. */
export const lockPerson = (tx: Tx, userId: string) => tx.select({ id: user.id }).from(user).where(eq(user.id, userId)).for("no key update");

export type Locked = typeof timeOff.$inferSelect;
/** The row, held until the change is done: a second answer waits here and then finds the first. */
export async function lockTimeOff(tx: Tx, id: string): Promise<Locked | null> {
  const [row] = await tx.select().from(timeOff).where(eq(timeOff.id, id)).for("update");
  return row ?? null;
}

/** Whose a row is, before anything is held. It never changes. */
export async function ownerOf(tx: Tx, id: string): Promise<string | null> {
  const [row] = await tx.select({ personId: timeOff.personId }).from(timeOff).where(eq(timeOff.id, id));
  return row?.personId ?? null;
}

/** The request that waits to take the place of this time off, held. */
export async function lockWaitingChange(tx: Tx, id: string): Promise<Locked | null> {
  const [row] = await tx.select().from(timeOff).where(and(eq(timeOff.replaces, id), eq(timeOff.state, "asked"))).for("update");
  return row ?? null;
}

/** Whether any request was made to take this one's place, answered or not. */
export async function hasChange(tx: Tx, id: string): Promise<boolean> {
  return (await tx.select({ id: timeOff.id }).from(timeOff).where(eq(timeOff.replaces, id)).limit(1)).length > 0;
}

export async function activePerson(tx: Tx, id: string): Promise<{ name: string; email: string } | null> {
  const [row] = await tx.select({ name: user.name, email: user.email }).from(user).where(and(eq(user.id, id), eq(user.active, true)));
  return row ?? null;
}

export const listActive = (tx: Tx) => tx.select({ id: user.id, name: user.name }).from(user).where(eq(user.active, true)).orderBy(asc(user.name), asc(user.id));

/** For the page of someone deactivated: whether they answered requests, and what of theirs waits. */
export async function leftTimeOff(tx: Tx, userId: string): Promise<{ approver: boolean; waiting: number }> {
  const [row] = await tx
    .select({ approverId: timeOffSettings.approverId, waiting: sql<number>`(select count(*)::int from time_off w where w.person_id = ${userId} and w.state = 'asked')` })
    .from(timeOffSettings);
  return { approver: row?.approverId === userId, waiting: row?.waiting ?? 0 };
}
