/** How many hand-ins wait, and how many things were sent back: the numbers in the menu and on Home. */

import { countOpenHandIns, countSentBack, readHandIns } from "@/data/receipts/hand-in";
import { withCountAccess, type Actor } from "./index";
import { openTx, run } from "./receipts-hand-in-access";

/** How many hand-ins wait for finance. Null without finance access. */
export async function countWaiting(actor: Actor | null): Promise<number | null> {
  return run(actor, "receipts.finance", "receipt_hand_in.waiting_counted", null, async (tx) => (await readHandIns(tx, { state: "open" })).length);
}

/** The menu's number beside My receipts or Mileage: one's own sent back by finance. A closed module has none. */
export async function countSentBackForMenu(actor: Actor | null, kind: "receipt" | "trip"): Promise<number> {
  return withCountAccess(actor, { permission: "receipts.use", action: "receipt.sent_back_counted", record: { type: "receipt_hand_in" } }, async (tx, a) =>
    (await openTx(tx, a)) ? countSentBack(tx, a.userId, kind) : 0,
  );
}

/** The menu's number beside Finance: the hand-ins in its Waiting list. */
export async function countWaitingForMenu(actor: Actor | null): Promise<number> {
  return withCountAccess(actor, { permission: "receipts.finance", action: "receipt_hand_in.menu_counted", record: { type: "receipt_hand_in" } }, async (tx, a) =>
    (await openTx(tx, a)) ? countOpenHandIns(tx) : 0,
  );
}
