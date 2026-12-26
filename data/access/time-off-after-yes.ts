import { and, eq, isNull } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { churchDate } from "@/data/core/church-date";
import { type ActionResult } from "@/data/core/result";
import { type Tx } from "@/data/platform/db";
import { waitsFor } from "@/data/time-off/model";
import { lockPerson, lockTimeOff, lockWaitingChange, type Locked } from "@/data/time-off/queries";
import { timeOff } from "@/data/time-off/schema";
import { Refusal } from "./communications";
import { type Actor, type UserActor } from "./index";
import { assertFreeTx, clean, SAME, sameDays, type AskInput, type Sent } from "./time-off-asking";
import { giveWayTx, ownYes } from "./time-off-agreed";
import { after, approverTx, change, CHANGED, CHECK, decides, GONE, stampOf } from "./time-off-change";
import { sendRequestEmailLater } from "./time-off-email";
import { firstNameOrAll } from "@/data/core/first-name";
import { isId } from "@/data/core/ids";

/** One's own time off after a yes (story 24.4): other days, cancelling, and putting a cancellation away. */

/** The person's own yes that is not over, held, as they saw it. The person is held already. */
async function lockOwnYesTx(tx: Tx, actor: UserActor, id: string, stamp: string, today: string): Promise<Locked> {
  const row = isId(id) ? await lockTimeOff(tx, id) : null;
  if (!row || row.personId !== actor.userId) throw new Refusal("not_found", GONE);
  if (row.state !== "yes" || stampOf(row) !== stamp) throw new Refusal("conflict", CHANGED);
  if (row.lastDay < today) throw new Refusal("conflict", "These days are over, so they can’t be changed.");
  return row;
}

/**
 * Other days for time off that has a yes: a new request that takes its place with its own yes. Until then, and after a
 * no, the old days stand. Asked again before an answer, the one that waits is changed, so there is only ever one. The
 * approver's own take the old days' place at once.
 */
export async function changeYes(actor: Actor | null, id: string, stamp: string, input: AskInput, now: Date = new Date()): Promise<ActionResult<Sent>> {
  let first = false;
  const result = await change<Sent>(actor, "time_off.change_asked", async (tx, a) => {
    const today = churchDate(now);
    await lockPerson(tx, a.userId);
    const approver = await approverTx(tx);
    const agreed = decides(approver, a.userId);
    const old = await lockOwnYesTx(tx, a, id, stamp, today);
    const values = clean(agreed ? { ...input, note: "" } : input, today, old.firstDay);
    if (sameDays(old, values)) throw new Refusal("invalid_input", CHECK, { days: SAME });
    const waiting = await lockWaitingChange(tx, id);
    await assertFreeTx(tx, a.userId, { first: values.firstDay, last: values.lastDay, part: values.part }, today, waiting ? [id, waiting.id] : [id]);
    if (agreed) await giveWayTx(tx, id);
    const to = waitsFor(a.userId, approver);
    const sent = { to: to ? firstNameOrAll(to.name) : null, agreed };
    const at = waiting ? after(waiting) : new Date();
    const rowId = waiting?.id ?? uuidv7();
    if (waiting) await tx.update(timeOff).set({ ...values, ...(agreed ? ownYes(a.userId, at) : {}), emailedState: null, updatedAt: at }).where(eq(timeOff.id, rowId));
    else await tx.insert(timeOff).values({ id: rowId, personId: a.userId, ...values, replaces: id, ...(agreed ? ownYes(a.userId, at) : { askedOf: approver.id }), createdAt: at, updatedAt: at });
    first = !waiting && !agreed;
    return { id: rowId, stamp: at.toISOString(), ...sent };
  }, () => ({ replaces: id }));
  if (result.ok && first) sendRequestEmailLater(result.data.id);
  return result;
}

/**
 * Cancelling needs no yes: the days leave Who's off at once, and whoever said yes reads it on Home; for the approver's own
 * there is nobody to tell. A change that waits stays, as a request of its own.
 */
export async function cancelTimeOff(actor: Actor | null, id: string, stamp: string, now: Date = new Date()) {
  return change<{ id: string }>(actor, "time_off.cancelled", async (tx, a) => {
    const today = churchDate(now);
    await lockPerson(tx, a.userId);
    const approver = await approverTx(tx);
    const row = await lockOwnYesTx(tx, a, id, stamp, today);
    await dropTx(tx, row, decides(approver, a.userId));
    return { id };
  });
}

/** Takes a yes out. `seen`: nobody is to be told of it. */
export async function dropTx(tx: Tx, row: Locked, seen: boolean) {
  const waiting = await lockWaitingChange(tx, row.id);
  // Its own moment stays, so an answer someone is about to give still counts.
  if (waiting) await tx.update(timeOff).set({ replaces: null }).where(eq(timeOff.id, waiting.id));
  await tx.update(timeOff).set({ state: "cancelled", answerSeenAt: seen ? new Date() : null, updatedAt: after(row) }).where(eq(timeOff.id, row.id));
}

/** “Got it” on a cancellation, by whoever had said yes. */
export async function markCancelSeen(actor: Actor | null, id: string) {
  return change<{ id: string }>(actor, "time_off.cancel_seen", async (tx, a) => {
    await approverTx(tx);
    const [row] = isId(id)
      ? await tx
          .update(timeOff)
          .set({ answerSeenAt: new Date() })
          .where(and(eq(timeOff.id, id), eq(timeOff.state, "cancelled"), eq(timeOff.answeredBy, a.userId), isNull(timeOff.answerSeenAt)))
          .returning({ id: timeOff.id })
      : [];
    if (!row) throw new Refusal("not_found", GONE);
    return { id };
  });
}
