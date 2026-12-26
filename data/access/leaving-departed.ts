/** Who counts as departed, who may reach what they left, and the words for refusing. */

import { eq } from "drizzle-orm";
import { user } from "@/data/core/schema";
import { can, type Permission } from "@/data/identity/permissions";
import { getActorStateTx } from "@/data/identity/users";
import type { Tx } from "@/data/platform/db";
import { toHandIn } from "@/data/receipts/hand-in";
import { handInTotals } from "@/data/receipts/hand-in-model";
import { type Actor, type UserActor } from "./index";

/** Finance reaches this as finance; anyone else needs to be keeping people. */
export const receiptsPermission = (actor: Actor | null): Permission => (actor?.kind === "user" && can(actor, "receipts.finance") ? "receipts.finance" : "user.manage");

export const receiptsOpenTx = async (tx: Tx, actor: UserActor) => can(actor, "receipts.use");

/** The person, only if deactivated. The row is held until the transaction ends, so they stay so. */
export async function departedTx(tx: Tx, userId: string) {
  const [row] = await tx.select({ id: user.id, name: user.name, active: user.active }).from(user).where(eq(user.id, userId)).for("share");
  return row && !row.active ? row : null;
}

export const financeNow = async (tx: Tx, userId: string) => {
  const state = await getActorStateTx(tx, userId);
  return !!state && can(state, "receipts.finance");
};

export const readyOf = async (tx: Tx, ownerId: string) => {
  const all = await toHandIn(tx, ownerId);
  const receipts = all.receipts.filter((r) => !r.problem);
  const trips = all.trips.filter((t) => !t.problem);
  return { all, receipts, trips, totals: handInTotals(receipts, trips) };
};

export const CLOSED = "Receipts isn't available.";
export const BACK = "They have been reactivated, so these are theirs again. Reload the page.";
export const CHANGED = "Something changed since this page loaded. Check the total and try again.";
