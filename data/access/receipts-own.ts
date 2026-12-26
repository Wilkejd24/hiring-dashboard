/** One's own receipt for the receipts-add files: the permission check, the row and its lock, and who may still change it. */

import { and, eq } from "drizzle-orm";
import * as z from "zod";
import { can } from "@/data/identity/permissions";
import { type Tx } from "@/data/platform/db";
import { lockHandInOfTx } from "@/data/receipts/hand-in";
import { type PaidBy, type ReceiptState } from "@/data/receipts/model";
import { receipt } from "@/data/receipts/schema";
import { withAccess, type Actor, type UserActor } from "./index";
import { financeInUseTx } from "./receipts-finance";

export const FILE_DELETE_FAILED = "receipt.file_delete_failed";
export const isId = (id: string) => z.uuid().safeParse(id).success;

/** `run` for an actor the module is open to; null (nothing found, no event) otherwise. */
export function own<T>(actor: Actor | null, action: string, id: string | null, run: (tx: Tx, actor: UserActor) => Promise<T | null>, details?: (result: T) => Record<string, unknown>) {
  return withAccess<T | null>(
    actor,
    {
      permission: "receipts.use",
      action,
      // A change the module's own rules turned down is not recorded as done.
      allowedAction: (r) => {
        const done = r as { ok?: boolean; as?: string };
        return done.ok === false ? `${action}_refused` : (done.as ?? action);
      },
      record: { type: "receipt", id },
      details: (r) => (details ? details(r as T) : {}),
    },
    async (tx, a) => (can(a, "receipts.use") ? run(tx, a) : null),
  );
}

export async function ownReceiptTx(tx: Tx, actor: UserActor, id: string, lock = false) {
  if (!isId(id)) return null;
  const query = tx.select().from(receipt).where(and(eq(receipt.id, id), eq(receipt.ownerId, actor.userId)));
  const [row] = await (lock ? query.for("update") : query);
  return row ?? null;
}

/**
 * Story 21.12: one's own receipt, locked, and the hand-in holding it if one does. A handed-in receipt may be corrected,
 * deleted or put back only while Finance is not in use; with Finance in use `locked` says it stays as it is.
 */
export async function changeableTx(tx: Tx, actor: UserActor, id: string) {
  if (!isId(id)) return null;
  const handInId = await lockHandInOfTx(tx, actor.userId, "receipt", id);
  const row = await ownReceiptTx(tx, actor, id, true);
  if (!row) return null;
  const handedIn = row.state !== "to_hand_in";
  return { row, handInId, handedIn, locked: handedIn && (await financeInUseTx(tx)) };
}

/** A church card receipt that is finished is "done", one's own money "paid back". */
export const stateFor = (state: ReceiptState, paidBy: PaidBy): ReceiptState => (state === "paid_back" || state === "done" ? (paidBy === "own" ? "paid_back" : "done") : state);

/** For the log: which hand-in the change reached into. */
export const handInDetails = (r: unknown) => {
  const id = (r as { handInId?: string | null }).handInId;
  return id ? { handInId: id } : {};
};
