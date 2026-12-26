import { and, eq } from "drizzle-orm";
import { type Tx } from "@/data/platform/db";
import { lockTimeOff } from "@/data/time-off/queries";
import { timeOff } from "@/data/time-off/schema";
import { after } from "./time-off-change";

/** What a yes does to the rows, and what the approver's own days are from the start (story 24.5). */

/** The approver's own days: a yes with nothing to answer, to email or to put away. */
export const ownYes = (userId: string, at: Date) => ({ state: "yes" as const, answeredBy: userId, answeredAt: at, answerSeenAt: at, askedOf: null });

/** The days with a yes that others take the place of. Returns their id; null when there is no yes there to give way. */
export async function giveWayTx(tx: Tx, id: string | null): Promise<string | null> {
  const old = id ? await lockTimeOff(tx, id) : null;
  if (!old || old.state !== "yes") return null;
  // Marked as seen: it was replaced, not cancelled, so nobody is told of a cancellation.
  await tx.update(timeOff).set({ state: "cancelled", answerSeenAt: new Date(), updatedAt: after(old) }).where(eq(timeOff.id, old.id));
  return old.id;
}

/** Someone made approver while days of their own wait: those are a yes now. The person is held already. */
export async function agreeWaitingTx(tx: Tx, userId: string) {
  const waiting = await tx
    .select()
    .from(timeOff)
    .where(and(eq(timeOff.personId, userId), eq(timeOff.state, "asked")))
    .for("update");
  for (const row of waiting) {
    const replaces = await giveWayTx(tx, row.replaces);
    const at = after(row);
    await tx.update(timeOff).set({ ...ownYes(userId, at), replaces, updatedAt: at }).where(eq(timeOff.id, row.id));
  }
}
