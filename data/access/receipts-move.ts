import type { YearTotals } from "@/data/receipts/move/mapping";
import type { PortalChoice } from "@/data/receipts/move/match";
import type { TakeBackCounts } from "@/data/receipts/move/take-back";

/**
 * Moving from the old receipt app (story 21.6), for `receipts.move` (admins) only, checked on every request. The backup is
 * opened in the browser; what arrives here is checked again. Events and logs hold ids, counts and kinds: never an
 * amount, a vendor, a place or a file name.
 */

export type { PortalChoice, TakeBackCounts, YearTotals };
export { getMovePage, type MovePage } from "./receipts-move-page";
export { checkMovePerson, checkMoveShared, type CheckYear, type PersonCheck, type SharedCheck } from "./receipts-move-check";
export { movePerson, moveShared, type PersonMoved } from "./receipts-move-rows";
export { planMoveFiles, storeMoveFile, verifyMovedFiles, type NeededCopy } from "./receipts-move-files";
export { compareMovePerson, type PersonCompare } from "./receipts-move-compare";
export { TAKE_BACK_CLOSED, takeBackMove } from "./receipts-move-take-back";
