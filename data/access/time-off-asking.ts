import { v7 as uuidv7 } from "uuid";
import { eq } from "drizzle-orm";
import { addDays, isDay } from "@/data/communications/days";
import { churchDate } from "@/data/core/church-date";
import { type ActionResult } from "@/data/core/result";
import { type Tx } from "@/data/platform/db";
import { AHEAD_MAX, daysWords, meets, NOTE_MAX, parts, waitsFor, type Days, type Part } from "@/data/time-off/model";
import { lockPerson, lockTimeOff, readOwnBetween, type Locked } from "@/data/time-off/queries";
import { timeOff } from "@/data/time-off/schema";
import { Refusal } from "./communications";
import { type Actor, type UserActor } from "./index";
import { giveWayTx, ownYes } from "./time-off-agreed";
import { after, approverTx, change, CHANGED, CHECK, decides, GONE, stampOf, text } from "./time-off-change";
import { sendRequestEmailLater } from "./time-off-email";
import { firstNameOrAll } from "@/data/core/first-name";
import { isId } from "@/data/core/ids";

/** Asking for time off, changing or taking back a request, and putting an answer away (story 24.1). */

export type AskInput = { first: string; last: string; part: Part; note: string };

export const SAME = "Those are the days you have now.";
export const sameDays = (row: Locked, values: { firstDay: string; lastDay: string; part: Part }) => row.firstDay === values.firstDay && row.lastDay === values.lastDay && row.part === values.part;

/** `keep`: the first day a request being changed already has, which may be past by now. */
export function clean(input: AskInput, today: string, keep: string | null) {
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
export async function assertFreeTx(tx: Tx, userId: string, days: Days, today: string, except: string[]) {
  const met = (await readOwnBetween(tx, userId, days.first, days.last, except)).find((o) => meets(days, o));
  if (met) throw new Refusal("invalid_input", CHECK, { days: met.state === "yes" ? `You already have ${daysWords(met, today)} off.` : `You already asked for ${daysWords(met, today)}.` });
}

export type Sent = { id: string; stamp: string; /** Who it waits for, by first name. */ to: string | null; /** The approver's own: a yes already. */ agreed: boolean };

export async function askForTimeOff(actor: Actor | null, input: AskInput, now: Date = new Date()): Promise<ActionResult<Sent>> {
  const result = await change<Sent>(actor, "time_off.asked", async (tx, a) => {
    const today = churchDate(now);
    // The person first: whoever is being made approver is asked nothing about themselves.
    await lockPerson(tx, a.userId);
    const approver = await approverTx(tx);
    const agreed = decides(approver, a.userId);
    const values = clean(agreed ? { ...input, note: "" } : input, today, null);
    await assertFreeTx(tx, a.userId, { first: values.firstDay, last: values.lastDay, part: values.part }, today, []);
    const at = new Date();
    const id = uuidv7();
    await tx.insert(timeOff).values({ id, personId: a.userId, ...values, ...(agreed ? ownYes(a.userId, at) : { askedOf: approver.id }), createdAt: at, updatedAt: at });
    const to = waitsFor(a.userId, approver);
    return { id, stamp: at.toISOString(), to: to ? firstNameOrAll(to.name) : null, agreed };
  });
  if (result.ok && !result.data.agreed) sendRequestEmailLater(result.data.id);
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
    await lockPerson(tx, a.userId);
    const approver = await approverTx(tx);
    const agreed = decides(approver, a.userId);
    const row = await lockOwnTx(tx, a, id, stamp);
    const values = clean(agreed ? { ...input, note: "" } : input, today, row.firstDay);
    const old = row.replaces ? await lockTimeOff(tx, row.replaces) : null;
    if (old && sameDays(old, values)) throw new Refusal("invalid_input", CHECK, { days: SAME });
    // The days a change would replace are not in its way.
    await assertFreeTx(tx, a.userId, { first: values.firstDay, last: values.lastDay, part: values.part }, today, old ? [id, old.id] : [id]);
    const at = after(row);
    const yes = agreed ? { ...ownYes(a.userId, at), replaces: await giveWayTx(tx, row.replaces) } : {};
    await tx.update(timeOff).set({ ...values, ...yes, emailedState: null, updatedAt: at }).where(eq(timeOff.id, id));
    const to = waitsFor(a.userId, approver);
    return { id, stamp: at.toISOString(), to: to ? firstNameOrAll(to.name) : null, agreed };
  });
}

export async function takeBackAsked(actor: Actor | null, id: string, stamp: string) {
  return change<{ id: string }>(actor, "time_off.taken_back", async (tx, a) => {
    await approverTx(tx);
    await lockOwnTx(tx, a, id, stamp);
    await tx.delete(timeOff).where(eq(timeOff.id, id));
    return { id };
  });
}

/** “Got it”: the person has read the answer they were shown. */
export async function markTimeOffSeen(actor: Actor | null, id: string, stamp: string) {
  return change<{ id: string }>(actor, "time_off.answer_seen", async (tx, a) => {
    await approverTx(tx);
    const row = isId(id) ? await lockTimeOff(tx, id) : null;
    if (!row || row.personId !== a.userId) throw new Refusal("not_found", GONE);
    // Answered again since: the new answer stays up.
    if ((row.state !== "yes" && row.state !== "no") || stampOf(row) !== stamp) throw new Refusal("conflict", CHANGED);
    // The stamp stays: seeing is not a change to the request.
    await tx.update(timeOff).set({ answerSeenAt: new Date() }).where(eq(timeOff.id, id));
    return { id };
  });
}
