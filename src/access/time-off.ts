import { eq, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import * as z from "zod";
import { addDays, isDay } from "@/src/communications/days";
import { churchDate } from "@/src/core/church-date";
import { NotPermittedError } from "@/src/core/errors";
import { fail, ok, type ActionResult } from "@/src/core/result";
import { getDb, type Tx } from "@/src/platform/db";
import { AHEAD_MAX, answerers, daysWords, firstName, meets, NOTE_MAX, parts, readersWords, REASON_MAX, UNDO_MS, waitingWords, type Days, type Deciders, type Off, type Part } from "@/src/time-off/model";
import { activePerson, countWaitingFor, listActive, lockPerson, lockTimeOff, readDeciders, readForHome, readOthers, readOwn, readOwnBetween, type Locked, type Row } from "@/src/time-off/queries";
import { timeOff, timeOffSettings } from "@/src/time-off/schema";
import { Refusal } from "./communications";
import { assertAccess, isAccessRefused, withAccess, withCountAccess, type Actor, type UserActor } from "./index";
import { sendAnswerEmailLater, sendRequestEmailLater } from "./time-off-email";

/**
 * Time off through the data access layer (epic 24). Asking and seeing one's own is everyone's (`time_off.use`), once an
 * admin has chosen who answers (`time_off.set_up`). Being the approver or the backup is no permission: it is read from
 * the setting in the same transaction, so an admin who is neither reads no request and no note. Someone else's request
 * answers like one that isn't there. Events hold ids and counts, never days, notes or reasons.
 */

const USE = "time_off.use" as const;
const SET_UP = "time_off.set_up" as const;

const GONE = "This request isn’t there any more.";
const CHANGED = "This request changed since you opened it. Reload the page to see it.";
const CHECK = "Check the highlighted fields.";

const isId = (id: unknown): id is string => z.uuid().safeParse(id).success;
const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const stampOf = (row: { updatedAt: Date }) => row.updatedAt.toISOString();
/** A later moment than the one before, so a stamp seen earlier never matches again. */
const after = (row: { updatedAt: Date }) => new Date(Math.max(Date.now(), row.updatedAt.getTime() + 1));

const CLOSED = "Time off isn’t set up yet.";
const closed = () => new NotPermittedError("module_closed", CLOSED);
async function decidersTx(tx: Tx, today: string): Promise<Deciders> {
  const found = await readDeciders(tx, today);
  if (!found) throw closed();
  return found;
}

// --- Reading ---------------------------------------------------------------------

export type MyTimeOff = Days & {
  id: string;
  stamp: string;
  state: "asked" | "yes" | "no";
  note: string;
  /** The line with a no. */
  reason: string;
  /** Who it waits for, or who answered. */
  line: string;
  by: string;
  /** Answered, and not put away yet. */
  unseen: boolean;
};

const mine = (r: Row, d: Deciders): MyTimeOff => ({
  id: r.id,
  stamp: stampOf(r),
  first: r.first,
  last: r.last,
  part: r.part,
  state: r.state as MyTimeOff["state"],
  note: r.note,
  reason: r.reason,
  by: r.answeredBy ? firstName(r.answeredBy) : "",
  line: r.state === "asked" ? waitingWords(r.personId, d) : r.answeredBy ? `${r.state === "yes" ? "Yes" : "No"} from ${firstName(r.answeredBy)}` : "",
  unseen: r.state !== "asked" && r.answerSeenAt === null,
});

const offOf = (r: Row): Off => ({ id: r.id, who: r.personId, name: r.name, first: r.first, last: r.last, part: r.part, asked: r.state === "asked" });

export type ToAnswer = Days & { id: string; stamp: string; personId: string; name: string; note: string; /** Everyone else on these days. */ others: Off[]; /** So long ago that who else was off is not read. */ old: boolean };
export type TimeOffHome = { today: string; toAnswer: ToAnswer[]; news: MyTimeOff[]; mine: MyTimeOff[] };

/** Home goes back this far for who else was off, for a request answered late. */
const BACK_DAYS = 31;
const SOON_DAYS = 28;

/** Home's rows, in one read. Null, and nothing recorded, when there is nothing for this person. */
export async function getTimeOffHome(actor: Actor | null, now: Date = new Date()): Promise<TimeOffHome | null> {
  return withAccess<TimeOffHome | null>(
    actor,
    { permission: USE, action: "time_off.home_listed", record: { type: "time_off" }, details: (r) => ({ toAnswer: r.toAnswer.length, own: r.news.length + r.mine.length }) },
    async (tx, a) => {
      const today = churchDate(now);
      const from = addDays(today, -BACK_DAYS);
      const found = await readForHome(tx, a.userId, today, from);
      if (!found) return null;
      const { deciders, rows } = found;
      const toAnswer = rows
        .filter((r) => r.state === "asked" && answerers(r.personId, deciders).some((p) => p.id === a.userId))
        .map((r): ToAnswer => ({
          id: r.id,
          stamp: stampOf(r),
          personId: r.personId,
          name: r.name,
          first: r.first,
          last: r.last,
          part: r.part,
          note: r.note,
          others: rows.filter((o) => o.personId !== r.personId && o.state !== "no" && meets(r, o)).map(offOf),
          old: r.first < from,
        }));
      const own = rows.filter((r) => r.personId === a.userId).map((r) => mine(r, deciders));
      const news = own.filter((r) => r.unseen);
      const soon = own.filter((r) => r.state === "asked" || (r.state === "yes" && r.last >= today && r.first <= addDays(today, SOON_DAYS)));
      return toAnswer.length + news.length + soon.length === 0 ? null : { today, toAnswer, news, mine: soon };
    },
  );
}

/**
 * The number on Home in the menu: requests waiting for this person. One statement for everyone else, and it says only
 * whether they are the approver or the backup.
 */
export async function countTimeOffForMenu(actor: Actor | null, now: Date = new Date()): Promise<number> {
  const request = { permission: USE, action: "time_off.menu_counted", record: { type: "time_off" } };
  const { userId } = await assertAccess(actor, request);
  const [job] = await getDb().select({ id: timeOffSettings.id }).from(timeOffSettings).where(sql`${userId} in (${timeOffSettings.approverId}, ${timeOffSettings.backupId})`);
  return job ? withCountAccess(actor, request, (tx, a) => countWaitingFor(tx, a.userId, churchDate(now))) : 0;
}

export type AskForm = { today: string; readers: string; others: Off[] };

/** For the Ask sheet: who else is off, and who will read the note. */
export async function getAskForm(actor: Actor | null, now: Date = new Date()): Promise<AskForm> {
  return withAccess<AskForm>(actor, { permission: USE, action: "time_off.ask_opened", record: { type: "time_off" }, details: (r) => ({ count: r.others.length }) }, async (tx, a) => {
    const today = churchDate(now);
    const found = await readOthers(tx, a.userId, today, today, addDays(today, AHEAD_MAX));
    if (!found) throw closed();
    return { today, readers: readersWords(a.userId, found.deciders), others: found.rows.map(offOf) };
  });
}

export type MyYear = { today: string; year: string; coming: MyTimeOff[]; earlier: MyTimeOff[] };

/** One's own, of one year. Null, and nothing recorded, while time off is not set up. */
export async function getMyTimeOff(actor: Actor | null, year: string | null = null, now: Date = new Date()): Promise<MyYear | null> {
  return withAccess<MyYear | null>(
    actor,
    { permission: USE, action: "time_off.own_listed", record: { type: "time_off" }, details: (r) => ({ count: r.coming.length + r.earlier.length }) },
    async (tx, a) => {
      const today = churchDate(now);
      const shown = year && /^20\d\d$/.test(year) ? year : today.slice(0, 4);
      const found = await readOwn(tx, a.userId, today, shown);
      if (!found) return null;
      const own = found.rows.map((r) => mine(r, found.deciders));
      const coming = own.filter((r) => (r.state === "asked" ? shown === today.slice(0, 4) || (r.first <= `${shown}-12-31` && r.last >= `${shown}-01-01`) : r.last >= today));
      return { today, year: shown, coming, earlier: own.filter((r) => r.state === "yes" && r.last < today).reverse() };
    },
  );
}

// --- Asking ----------------------------------------------------------------------

/** One change. `run` throws Refusal to leave everything as it was. */
async function change<T extends { id: string }>(actor: Actor | null, action: string, run: (tx: Tx, actor: UserActor) => Promise<T>): Promise<ActionResult<T>> {
  try {
    return ok(await withAccess<T>(actor, { permission: USE, action, record: { type: "time_off", id: (r) => (r as T).id } }, run));
  } catch (error) {
    if (isAccessRefused(error)) return fail("forbidden", error.message);
    if (error instanceof Refusal) return fail(error.code, error.message, error.fields);
    throw error;
  }
}

export type AskInput = { first: string; last: string; part: Part; note: string };

/** `keep`: the first day a request being changed already has, which may be past by now. */
function clean(input: AskInput, today: string, keep: string | null) {
  const problems: Record<string, string> = {};
  const first = text(input?.first);
  const last = text(input?.last) || first;
  const part = first === last && parts.includes(input?.part) ? input.part : "all";
  if (!isDay(first) || !isDay(last)) problems.days = "Choose your days.";
  else if (last < first) problems.days = "The last day is before the first.";
  else if (first < today && first !== keep) problems.days = "Choose today or later days.";
  else if (last > addDays(today, AHEAD_MAX)) problems.days = "Choose days within a year from now.";
  const note = text(input?.note);
  if (note.length > NOTE_MAX) problems.note = `Keep the note under ${NOTE_MAX} characters.`;
  if (Object.keys(problems).length > 0) throw new Refusal("invalid_input", CHECK, problems);
  return { firstDay: first, lastDay: last, part, note };
}

/** With the person's row held, so that two sends at once leave one request. */
async function assertFreeTx(tx: Tx, userId: string, days: Days, today: string, except: string | null) {
  const met = (await readOwnBetween(tx, userId, days.first, days.last, except)).find((o) => meets(days, o));
  if (met) throw new Refusal("invalid_input", CHECK, { days: met.state === "yes" ? `You already have ${daysWords(met, today)} off.` : `You already asked for ${daysWords(met, today)}.` });
}

export type Sent = { id: string; stamp: string; /** Who it waits for, by first name. */ to: string | null };

export async function askForTimeOff(actor: Actor | null, input: AskInput, now: Date = new Date()): Promise<ActionResult<Sent>> {
  const result = await change<Sent>(actor, "time_off.asked", async (tx, a) => {
    const today = churchDate(now);
    const deciders = await decidersTx(tx, today);
    const values = clean(input, today, null);
    await lockPerson(tx, a.userId);
    await assertFreeTx(tx, a.userId, { first: values.firstDay, last: values.lastDay, part: values.part }, today, null);
    const at = new Date();
    const id = uuidv7();
    const askedOf = a.userId === deciders.approver.id ? deciders.backup.id : deciders.approver.id;
    await tx.insert(timeOff).values({ id, personId: a.userId, ...values, askedOf, createdAt: at, updatedAt: at });
    const [to] = answerers(a.userId, deciders);
    return { id, stamp: at.toISOString(), to: to ? firstName(to.name) : null };
  });
  if (result.ok) sendRequestEmailLater(result.data.id);
  return result;
}

/** The person's own request that still waits, held, as they saw it. */
async function lockOwnTx(tx: Tx, actor: UserActor, id: string, stamp: string): Promise<Locked> {
  const row = isId(id) ? await lockTimeOff(tx, id) : null;
  if (!row || row.personId !== actor.userId) throw new Refusal("not_found", GONE);
  if (row.state !== "asked") throw new Refusal("conflict", "This has already been answered. Reload the page to see how.");
  if (stampOf(row) !== stamp) throw new Refusal("conflict", CHANGED);
  return row;
}

export async function changeAsked(actor: Actor | null, id: string, stamp: string, input: AskInput, now: Date = new Date()): Promise<ActionResult<Sent>> {
  // A yes to the days before may have been emailed: the answer to these is a new one.
  return change<Sent>(actor, "time_off.ask_changed", async (tx, a) => {
    const today = churchDate(now);
    const deciders = await decidersTx(tx, today);
    await lockPerson(tx, a.userId);
    const row = await lockOwnTx(tx, a, id, stamp);
    const values = clean(input, today, row.firstDay);
    await assertFreeTx(tx, a.userId, { first: values.firstDay, last: values.lastDay, part: values.part }, today, id);
    const at = after(row);
    await tx.update(timeOff).set({ ...values, emailedState: null, updatedAt: at }).where(eq(timeOff.id, id));
    const [to] = answerers(a.userId, deciders);
    return { id, stamp: at.toISOString(), to: to ? firstName(to.name) : null };
  });
}

export async function takeBackAsked(actor: Actor | null, id: string, stamp: string) {
  return change<{ id: string }>(actor, "time_off.taken_back", async (tx, a) => {
    await decidersTx(tx, churchDate(new Date()));
    await lockOwnTx(tx, a, id, stamp);
    await tx.delete(timeOff).where(eq(timeOff.id, id));
    return { id };
  });
}

/** “Got it”: the person has read the answer they were shown. */
export async function markTimeOffSeen(actor: Actor | null, id: string, stamp: string) {
  return change<{ id: string }>(actor, "time_off.answer_seen", async (tx, a) => {
    await decidersTx(tx, churchDate(new Date()));
    const row = isId(id) ? await lockTimeOff(tx, id) : null;
    if (!row || row.personId !== a.userId) throw new Refusal("not_found", GONE);
    // Answered again since: the new answer stays up.
    if ((row.state !== "yes" && row.state !== "no") || stampOf(row) !== stamp) throw new Refusal("conflict", CHANGED);
    // The stamp stays: seeing is not a change to the request.
    await tx.update(timeOff).set({ answerSeenAt: new Date() }).where(eq(timeOff.id, id));
    return { id };
  });
}

// --- Answering -------------------------------------------------------------------

/** The row, held, for someone who may answer it. For anyone else it isn't there. */
async function lockToAnswerTx(tx: Tx, actor: UserActor, id: string, now: Date) {
  const deciders = await decidersTx(tx, churchDate(now));
  const row = isId(id) ? await lockTimeOff(tx, id) : null;
  const person = row && answerers(row.personId, deciders).some((p) => p.id === actor.userId) ? await activePerson(tx, row.personId) : null;
  if (!row || !person) throw new Refusal("not_found", GONE);
  return { row, person };
}

export type Answered = { id: string; stamp: string; name: string };

export async function answerTimeOff(actor: Actor | null, id: string, stamp: string, answer: { yes: true } | { yes: false; reason: string }, now: Date = new Date()): Promise<ActionResult<Answered>> {
  const yes = answer?.yes === true;
  const result = await change<Answered>(actor, yes ? "time_off.said_yes" : "time_off.said_no", async (tx, a) => {
    const { row, person } = await lockToAnswerTx(tx, a, id, now);
    if (row.state !== "asked") throw new Refusal("conflict", "Someone has already answered this. Reload the page.");
    if (stampOf(row) !== stamp) throw new Refusal("conflict", CHANGED);
    const reason = answer.yes === true ? "" : text(answer?.reason);
    if (!yes && (!reason || reason.length > REASON_MAX)) throw new Refusal("invalid_input", CHECK, { reason: `Say why, in up to ${REASON_MAX} characters.` });
    const at = after(row);
    await tx.update(timeOff).set({ state: yes ? "yes" : "no", reason, answeredBy: a.userId, answeredAt: at, answerSeenAt: null, updatedAt: at }).where(eq(timeOff.id, id));
    return { id, stamp: at.toISOString(), name: firstName(person.name) };
  });
  if (result.ok) sendAnswerEmailLater(id);
  return result;
}

/** Undo in the message after a yes: the request waits again. Only for the person who said it, and only for a few minutes. */
export async function undoYes(actor: Actor | null, id: string, stamp: string, now: Date = new Date()): Promise<ActionResult<Answered>> {
  return change<Answered>(actor, "time_off.yes_undone", async (tx, a) => {
    const deciders = await decidersTx(tx, churchDate(now));
    const row = isId(id) ? await lockTimeOff(tx, id) : null;
    const person = row && row.answeredBy === a.userId && row.personId !== a.userId && [deciders.approver.id, deciders.backup.id].includes(a.userId) ? await activePerson(tx, row.personId) : null;
    if (!row || !person) throw new Refusal("not_found", GONE);
    if (row.state !== "yes" || stampOf(row) !== stamp || now.getTime() - (row.answeredAt?.getTime() ?? 0) > UNDO_MS) throw new Refusal("conflict", "This can’t be undone any more.");
    const at = after(row);
    await tx.update(timeOff).set({ state: "asked", answeredBy: null, answeredAt: null, answerSeenAt: null, updatedAt: at }).where(eq(timeOff.id, id));
    return { id, stamp: at.toISOString(), name: firstName(person.name) };
  });
}

// --- Settings --------------------------------------------------------------------

export type TimeOffSetup = { people: { id: string; name: string }[]; approver: { id: string; name: string; active: boolean } | null; backup: { id: string; name: string; active: boolean } | null };

/** Settings → Time off. A refusal is recorded; the read itself is not, as for the other settings. */
export async function getTimeOffSetup(actor: Actor | null, now: Date = new Date()): Promise<TimeOffSetup> {
  await assertAccess(actor, { permission: SET_UP, action: "time_off_setup.viewed", record: { type: "time_off_setup" } });
  const db = getDb() as unknown as Tx;
  const [people, deciders] = await Promise.all([listActive(db), readDeciders(db, churchDate(now))]);
  return { people, approver: deciders?.approver ?? null, backup: deciders?.backup ?? null };
}

/** Requests that wait move to whoever is chosen now. */
export async function saveTimeOffSetup(actor: Actor | null, input: { approverId: string; backupId: string }): Promise<ActionResult<{ saved: true }>> {
  try {
    return ok(
      await withAccess<{ saved: true; approverId: string; backupId: string }>(
        actor,
        { permission: SET_UP, action: "time_off_setup.saved", record: { type: "time_off_setup" }, details: (r) => ({ approverId: r.approverId, backupId: r.backupId }) },
        async (tx, a) => {
          const approverId = text(input?.approverId);
          const backupId = text(input?.backupId);
          const problems: Record<string, string> = {};
          if (!isId(approverId) || !(await activePerson(tx, approverId))) problems.approverId = "Choose who approves.";
          if (!isId(backupId) || !(await activePerson(tx, backupId))) problems.backupId = "Choose a backup.";
          else if (approverId === backupId) problems.backupId = "Choose someone else as the backup.";
          if (Object.keys(problems).length > 0) throw new Refusal("invalid_input", CHECK, problems);
          const values = { approverId, backupId, updatedBy: a.userId, updatedAt: new Date() };
          await tx.insert(timeOffSettings).values({ id: 1, ...values }).onConflictDoUpdate({ target: timeOffSettings.id, set: values });
          await tx
            .update(timeOff)
            .set({ askedOf: sql`case when ${timeOff.personId} = ${approverId}::uuid then ${backupId}::uuid else ${approverId}::uuid end` })
            .where(eq(timeOff.state, "asked"));
          return { saved: true, approverId, backupId };
        },
      ).then(() => ({ saved: true as const })),
    );
  } catch (error) {
    if (isAccessRefused(error)) return fail("forbidden", error.message);
    if (error instanceof Refusal) return fail(error.code, error.message, error.fields);
    throw error;
  }
}
