import type { HandInSummary } from "@/data/receipts/hand-in";

/**
 * Handing in and Finance through the data access layer (story 21.4).
 * - One's own (`receipts.use`): the owner is the signed-in person, never taken from the request.
 * - Finance (`receipts.finance`): only what a hand-in holds now, never a draft and nothing sent or taken back.
 *   Nobody finishes their own hand-in unless nobody else has finance access. The same goes for one they handed in
 *   for someone who left (story 19.9, ./leaving): they made the claim, so someone else pays it.
 * A module closed to the person answers as if there were nothing. Events hold ids and counts only.
 */

export type { HandInSummary };
export { CLOSED, HAND_IN_GONE, run } from "./receipts-hand-in-access";
export { FINANCE_NOW, getHandInScreen, getHandInSummary, getMyNotes, handIn, idList, REFUSED, setReceiptAccount, takeBack } from "./receipts-hand-in-own";
export type { GlanceReceipt, HandedIn, HandInScreen, HandInSummaryLine } from "./receipts-hand-in-own";
export { findHandedInFile, getFinance, getFinanceHandIn, MADE_HAND_IN, markPaidBack, OWN_HAND_IN, sendBack, undoPaidBack, type FinanceHandIn, type FinanceList } from "./receipts-hand-in-finance";
export { countSentBackForMenu, countWaiting, countWaitingForMenu } from "./receipts-hand-in-counts";
export { getFinanceExport, getMyExport, withFiles, type ExportData, type ExportReceipt, type OwnSelection } from "./receipts-hand-in-export";
