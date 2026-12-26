/** Takes the whole move back, while only the admins have Receipts. */

import { errorFields } from "@/data/core/log";
import { type ActionResult } from "@/data/core/result";
import { storageDeletedTx, storageDeleteFailedTx } from "@/data/hiring/storage-deletions";
import { getDb } from "@/data/platform/db";
import { getFileStore } from "@/data/platform/files";
import { lockMove } from "@/data/receipts/move/apply";
import { MOVE_ACTIONS } from "@/data/receipts/move/plan";
import { takeBackTx, type TakeBackCounts } from "@/data/receipts/move/take-back";
import { type Actor } from "./index";
import { othersUseReceipts } from "./receipts-finance";
import { attempt, recorded, Refusal } from "./receipts-move-request";

export const TAKE_BACK_CLOSED = "People besides the admins have Receipts now, so the move can't be taken back.";

/** Files deleted while the person waits; the daily clean-up deletes the rest of the queue. */
const DELETE_NOW = 100;

export async function takeBackMove(actor: Actor | null): Promise<ActionResult<TakeBackCounts>> {
  return attempt(actor, MOVE_ACTIONS.takenBack, async () => {
    const done = await recorded(
      actor,
      MOVE_ACTIONS.takenBack,
      { type: "receipt_move" },
      async (tx, a) => {
        await lockMove(tx);
        if (await othersUseReceipts(tx)) throw new Refusal("open", TAKE_BACK_CLOSED);
        return takeBackTx(tx, a.userId);
      },
      (r) => ({ receipts: r.receipts, trips: r.trips, usualTrips: r.usualTrips, kept: r.kept, files: r.keys.length }),
    );
    for (const key of done.keys.slice(0, DELETE_NOW)) {
      try {
        await getFileStore().delete(key);
        await getDb().transaction((tx) => storageDeletedTx(tx, key));
      } catch (error) {
        const fields = errorFields(error);
        console.error("receipt_move.file_delete_failed", fields);
        await getDb().transaction((tx) => storageDeleteFailedTx(tx, key, fields.code ?? fields.error)).catch((inner) => console.error("receipt_move.file_delete_failed", errorFields(inner)));
      }
    }
    return { receipts: done.receipts, trips: done.trips, usualTrips: done.usualTrips, kept: done.kept, setup: done.setup };
  });
}
