/** Writes the rows of the move: what is shared first, then one person at a time. */

import { type ActionResult } from "@/data/core/result";
import { applyPersonTx, applySharedTx, lockMove } from "@/data/receipts/move/apply";
import { sharedSchema } from "@/data/receipts/move/input";
import { MOVE_ACTIONS, planPerson } from "@/data/receipts/move/plan";
import { type Actor } from "./index";
import { attempt, personRequest, read, recorded, Refusal, UNREADABLE } from "./receipts-move-request";

export async function moveShared(actor: Actor | null, raw: unknown): Promise<ActionResult<{ accounts: number; rates: number; church: boolean }>> {
  return attempt(actor, MOVE_ACTIONS.sharedMoved, async () => {
    const shared = sharedSchema.safeParse(read(raw));
    if (!shared.success) throw new Refusal("invalid_input", UNREADABLE);
    return recorded(
      actor,
      MOVE_ACTIONS.sharedMoved,
      { type: "receipt_move" },
      (tx, a) => applySharedTx(tx, shared.data, a.userId),
      (r) => r,
    );
  });
}

export type PersonMoved = { receipts: number; files: number; trips: number; usualTrips: number; problems: string[] };

/** All of one person's rows in one change. Their files are stored first. */
export async function movePerson(actor: Actor | null, raw: unknown): Promise<ActionResult<PersonMoved>> {
  return attempt(actor, MOVE_ACTIONS.personMoved, async () => {
    const { userId, shared, person } = await personRequest(raw);
    const moved = await recorded(
      actor,
      MOVE_ACTIONS.personMoved,
      { type: "receipt_person", id: userId },
      async (tx) => {
        await lockMove(tx);
        return applyPersonTx(tx, userId, person, await planPerson(tx, userId, shared, person));
      },
      (r) => ({ receipts: r.receipts, files: r.files, trips: r.trips, usualTrips: r.usualTrips, handIns: r.handedIn, filled: r.filled }),
    );
    return { receipts: moved.receipts, files: moved.files, trips: moved.trips, usualTrips: moved.usualTrips, problems: moved.problems };
  });
}
