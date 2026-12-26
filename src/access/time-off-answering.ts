import { eq } from "drizzle-orm";
import { churchDate } from "@/src/core/church-date";
import { type ActionResult } from "@/src/core/result";
import { type Tx } from "@/src/platform/db";
import { answerers, firstName, meets, REASON_MAX, UNDO_MS } from "@/src/time-off/model";
import { activePerson, hasChange, lockPerson, lockTimeOff, ownerOf, readOwnBetween, type Locked } from "@/src/time-off/queries";
import { timeOff } from "@/src/time-off/schema";
import { Refusal } from "./communications";
import { type Actor, type UserActor } from "./index";
import { after, change, CHANGED, CHECK, decidersTx, decides, GONE, isId, stampOf, text } from "./time-off-change";
import { sendAnswerEmailLater } from "./time-off-email";

/** Saying yes or no, and Undo (story 24.2). Someone else's request answers like one that isn't there. */

/**
 * The row, held, with its person held first: what they change and what is answered then happen one at a time, and two
 * rows of theirs are never held in two orders.
 */
async function lockOfPersonTx(tx: Tx, id: string): Promise<Locked | null> {
  const personId = isId(id) ? await ownerOf(tx, id) : null;
  if (!personId) return null;
  await lockPerson(tx, personId);
  return lockTimeOff(tx, id);
}

/** The row, held, for someone who may answer it. For anyone else it isn't there. */
async function lockToAnswerTx(tx: Tx, actor: UserActor, id: string, now: Date) {
  const deciders = await decidersTx(tx, churchDate(now));
  const row = await lockOfPersonTx(tx, id);
  const person = row && answerers(row.personId, deciders).some((p) => p.id === actor.userId) ? await activePerson(tx, row.personId) : null;
  if (!row || !person) throw new Refusal("not_found", GONE);
  return { row, person };
}

/** A yes to other days: the old ones give way in the same transaction. Returns what the new row then replaces. */
async function replaceTx(tx: Tx, row: Locked): Promise<string | null> {
  const old = row.replaces ? await lockTimeOff(tx, row.replaces) : null;
  if (!old || old.state !== "yes") return null;
  // Marked as seen: it was replaced, not cancelled, so nobody is told of a cancellation.
  await tx.update(timeOff).set({ state: "cancelled", answerSeenAt: new Date(), updatedAt: after(old) }).where(eq(timeOff.id, old.id));
  return old.id;
}

export type Answered = { id: string; stamp: string; name: string; replaces?: string | null };

export async function answerTimeOff(actor: Actor | null, id: string, stamp: string, answer: { yes: true } | { yes: false; reason: string }, now: Date = new Date()): Promise<ActionResult<Answered>> {
  const yes = answer?.yes === true;
  const result = await change<Answered>(actor, yes ? "time_off.said_yes" : "time_off.said_no", async (tx, a) => {
    const { row, person } = await lockToAnswerTx(tx, a, id, now);
    if (row.state !== "asked") throw new Refusal("conflict", "Someone has already answered this. Reload the page.");
    if (stampOf(row) !== stamp) throw new Refusal("conflict", CHANGED);
    const reason = answer.yes === true ? "" : text(answer?.reason);
    if (!yes && (!reason || reason.length > REASON_MAX)) throw new Refusal("invalid_input", CHECK, { reason: `Say why, in up to ${REASON_MAX} characters.` });
    const at = after(row);
    // After a no the old days stand, and the request still says which days it was about.
    const replaces = yes ? await replaceTx(tx, row) : row.replaces;
    await tx.update(timeOff).set({ state: yes ? "yes" : "no", reason, replaces, answeredBy: a.userId, answeredAt: at, answerSeenAt: null, updatedAt: at }).where(eq(timeOff.id, id));
    return { id, stamp: at.toISOString(), name: firstName(person.name), replaces };
  }, (r) => ({ replaces: r.replaces }));
  if (result.ok) sendAnswerEmailLater(id);
  return result;
}

const NOT_UNDONE = "This can’t be undone any more.";

/** Undo of a yes to other days: the days it replaced come back, unless something else has since taken their place. */
async function restoreTx(tx: Tx, row: Locked) {
  if (!row.replaces) return;
  const old = await lockTimeOff(tx, row.replaces);
  if (!old || old.state !== "cancelled") throw new Refusal("conflict", NOT_UNDONE);
  const days = { first: old.firstDay, last: old.lastDay, part: old.part };
  if ((await readOwnBetween(tx, row.personId, days.first, days.last, [row.id, old.id])).some((o) => meets(days, o))) throw new Refusal("conflict", NOT_UNDONE);
  await tx.update(timeOff).set({ state: "yes", updatedAt: after(old) }).where(eq(timeOff.id, old.id));
}

/** Undo in the message after a yes: the request waits again. Only for the person who said it, and only for a few minutes. */
export async function undoYes(actor: Actor | null, id: string, stamp: string, now: Date = new Date()): Promise<ActionResult<Answered>> {
  return change<Answered>(actor, "time_off.yes_undone", async (tx, a) => {
    const deciders = await decidersTx(tx, churchDate(now));
    const row = await lockOfPersonTx(tx, id);
    const person = row && row.answeredBy === a.userId && !row.addedBy && row.personId !== a.userId && decides(deciders, a.userId) ? await activePerson(tx, row.personId) : null;
    if (!row || !person) throw new Refusal("not_found", GONE);
    // A change of these days asked for since would be left without them.
    if (row.state !== "yes" || stampOf(row) !== stamp || now.getTime() - (row.answeredAt?.getTime() ?? 0) > UNDO_MS || (await hasChange(tx, id))) throw new Refusal("conflict", NOT_UNDONE);
    await restoreTx(tx, row);
    const at = after(row);
    await tx.update(timeOff).set({ state: "asked", answeredBy: null, answeredAt: null, answerSeenAt: null, updatedAt: at }).where(eq(timeOff.id, id));
    return { id, stamp: at.toISOString(), name: firstName(person.name), replaces: row.replaces };
  }, (r) => ({ replaces: r.replaces }));
}
