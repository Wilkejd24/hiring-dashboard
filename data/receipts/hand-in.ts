
/**
 * Handing in, taking back, paying back and sending back (story 21.4). Every change here runs in the caller's one
 * transaction, locks what it changes, and either does all of it or nothing. Who may call which is decided in
 * `data/access/receipts-hand-in.ts`.
 */

export { notesFor } from "./hand-in-notes";
export { countSentBack, listedReceipts, owedCents, toHandIn } from "./hand-in-waiting";
export { handInTx, type HandInOptions, type HandInRequest, type HandInResult } from "./hand-in-make";
export { countOpenHandIns, readHandIns, type HandInContent, type HandInSummary } from "./hand-in-read";
export { markPaidTx, sendBackTx, takeBackTx, undoPaidTx, type HandInWho } from "./hand-in-finish";
export { closeIfEmptyTx, heldItemTx, lockHandInOfTx, putBackTx, type Kind } from "./hand-in-single-item";
