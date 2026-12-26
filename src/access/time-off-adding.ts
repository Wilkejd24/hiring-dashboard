import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { addDays, isDay } from "@/src/communications/days";
import { churchDate } from "@/src/core/church-date";
import { NotPermittedError } from "@/src/core/errors";
import { type ActionResult } from "@/src/core/result";
import { type Tx } from "@/src/platform/db";
import { AHEAD_MAX, daysWords, firstName, meets, parts, type Days, type Off, type Part } from "@/src/time-off/model";
import { activePerson, listActive, lockPerson, lockTimeOff, lockWaitingChange, ownerOf, readEveryone, readOwnBetween, type Locked } from "@/src/time-off/queries";
import { timeOff } from "@/src/time-off/schema";
import { Refusal } from "./communications";
import { withAccess, type Actor, type UserActor } from "./index";
import { dropTx } from "./time-off-after-yes";
import { after, change, CHANGED, CHECK, closed, decidersTx, decides, GONE, isId, stampOf, text, USE } from "./time-off-change";

/**
 * Time off put in for somebody else (story 24.4), by the approver or the backup, never for themselves. It counts as a
 * yes and sends no email. The same two can correct or remove what was added.
 */

const NOT_YOURS = "Only the approver and the backup can add time off for someone.";

async function assertDecidesTx(tx: Tx, actor: UserActor, today: string) {
  if (!decides(await decidersTx(tx, today), actor.userId)) throw new NotPermittedError("not_time_off_decider", NOT_YOURS);
}

/** How far back days can be added, for what came by email: from the start of last year. */
export const earliestDay = (today: string) => `${Number(today.slice(0, 4)) - 1}-01-01`;

export type DaysInput = { first: string; last: string; part: Part };

function clean(input: DaysInput, today: string) {
  const first = text(input?.first);
  const last = text(input?.last) || first;
  const part = first === last && parts.includes(input?.part) ? input.part : "all";
  const problem =
    !isDay(first) || !isDay(last) ? "Choose the days." : last < first ? "The last day is before the first." : first < earliestDay(today) ? "Those days are too long ago." : last > addDays(today, AHEAD_MAX) ? "Choose days within a year from now." : null;
  if (problem) throw new Refusal("invalid_input", CHECK, { days: problem });
  return { firstDay: first, lastDay: last, part };
}

async function assertFreeTx(tx: Tx, personId: string, name: string, days: Days, today: string, except: string[]) {
  const met = (await readOwnBetween(tx, personId, days.first, days.last, except)).find((o) => meets(days, o));
  if (met) throw new Refusal("invalid_input", CHECK, { days: `${firstName(name)} already ${met.state === "yes" ? `has ${daysWords(met, today)} off` : `asked for ${daysWords(met, today)}`}.` });
}

export type AddForm = { today: string; earliest: string; people: { id: string; name: string }[]; others: Off[] };

/** For the sheet: who it can be for, and who is off. */
export async function getAddForm(actor: Actor | null, now: Date = new Date()): Promise<AddForm> {
  return withAccess<AddForm>(actor, { permission: USE, action: "time_off.add_opened", record: { type: "time_off" }, details: (r) => ({ count: r.others.length }) }, async (tx, a) => {
    const today = churchDate(now);
    await assertDecidesTx(tx, a, today);
    const earliest = earliestDay(today);
    const found = await readEveryone(tx, today, earliest, addDays(today, AHEAD_MAX));
    if (!found) throw closed();
    const others = found.rows.filter((r) => r.state === "yes").map((r) => ({ id: r.id, who: r.personId, name: r.name, first: r.first, last: r.last, part: r.part, asked: false }));
    return { today, earliest, people: (await listActive(tx)).filter((p) => p.id !== a.userId), others };
  });
}

export type Added = { id: string; personId: string; name: string };

export async function addTimeOff(actor: Actor | null, personId: string, input: DaysInput, now: Date = new Date()): Promise<ActionResult<Added>> {
  return change<Added>(actor, "time_off.added", async (tx, a) => {
    const today = churchDate(now);
    await assertDecidesTx(tx, a, today);
    const forId = text(personId);
    if (isId(forId)) await lockPerson(tx, forId);
    const person = isId(forId) && forId !== a.userId ? await activePerson(tx, forId) : null;
    if (!person) throw new Refusal("invalid_input", CHECK, { personId: "Choose who it is for." });
    const values = clean(input, today);
    await assertFreeTx(tx, forId, person.name, { first: values.firstDay, last: values.lastDay, part: values.part }, today, []);
    const id = uuidv7();
    const at = new Date();
    await tx.insert(timeOff).values({ id, personId: forId, ...values, state: "yes", addedBy: a.userId, answeredBy: a.userId, answeredAt: at, createdAt: at, updatedAt: at });
    return { id, personId: forId, name: firstName(person.name) };
  }, (r) => ({ personId: r.personId }));
}

/** Something added for someone else, held, as it was seen, with its person held first. */
async function lockAddedTx(tx: Tx, actor: UserActor, id: string, stamp: string): Promise<Locked> {
  const personId = isId(id) ? await ownerOf(tx, id) : null;
  if (!personId || personId === actor.userId) throw new Refusal("not_found", GONE);
  await lockPerson(tx, personId);
  const row = await lockTimeOff(tx, id);
  if (!row || !row.addedBy) throw new Refusal("not_found", GONE);
  if (row.state !== "yes" || stampOf(row) !== stamp) throw new Refusal("conflict", CHANGED);
  return row;
}

export async function correctAdded(actor: Actor | null, id: string, stamp: string, input: DaysInput, now: Date = new Date()): Promise<ActionResult<Added>> {
  return change<Added>(actor, "time_off.added_corrected", async (tx, a) => {
    const today = churchDate(now);
    await assertDecidesTx(tx, a, today);
    const row = await lockAddedTx(tx, a, id, stamp);
    const person = await activePerson(tx, row.personId);
    if (!person) throw new Refusal("not_found", GONE);
    const values = clean(input, today);
    // A change of these days that waits is not in their way.
    const waiting = await lockWaitingChange(tx, id);
    await assertFreeTx(tx, row.personId, person.name, { first: values.firstDay, last: values.lastDay, part: values.part }, today, waiting ? [id, waiting.id] : [id]);
    await tx.update(timeOff).set({ ...values, answeredBy: a.userId, answerSeenAt: null, updatedAt: after(row) }).where(eq(timeOff.id, id));
    return { id, personId: row.personId, name: firstName(person.name) };
  }, (r) => ({ personId: r.personId }));
}

export async function removeAdded(actor: Actor | null, id: string, stamp: string, now: Date = new Date()) {
  return change<{ id: string; personId: string }>(actor, "time_off.added_removed", async (tx, a) => {
    await assertDecidesTx(tx, a, churchDate(now));
    const row = await lockAddedTx(tx, a, id, stamp);
    await dropTx(tx, row, true);
    return { id, personId: row.personId };
  }, (r) => ({ personId: r.personId }));
}
