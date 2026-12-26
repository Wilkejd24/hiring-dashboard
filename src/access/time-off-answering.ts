import { eq } from "drizzle-orm";
import { churchDate } from "@/src/core/church-date";
import { type ActionResult } from "@/src/core/result";
import { type Tx } from "@/src/platform/db";
import { answerers, firstName, REASON_MAX, UNDO_MS } from "@/src/time-off/model";
import { activePerson, lockTimeOff } from "@/src/time-off/queries";
import { timeOff } from "@/src/time-off/schema";
import { Refusal } from "./communications";
import { type Actor, type UserActor } from "./index";
import { after, change, CHANGED, CHECK, decidersTx, GONE, isId, stampOf, text } from "./time-off-change";
import { sendAnswerEmailLater } from "./time-off-email";

/** Saying yes or no, and Undo (story 24.2). Someone else's request answers like one that isn't there. */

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
