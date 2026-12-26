import type { Account } from "@/data/receipts/accounts";

/**
 * Adding, reading, checking, listing and deleting one's own receipts (story 21.2). Everything here is reached with
 * `receipts.use` and is the signed-in person's own: the owner comes from the actor, never from the request, and a
 * module closed to the person answers as if there were nothing. Events and logs hold ids and counts only: no vendor,
 * amount, card digits or file name. Finance's way to a handed-in receipt's files comes with story 21.4.
 */

export type { Account };
export { listReceiptRows, type ReceiptListRow } from "./receipts-list";
export { getReceiptView, type ReceiptView, type ReceiptViewFile } from "./receipts-view";
export { addReceiptFile, type AddedReceiptFile, type AddReceiptFile } from "./receipts-upload";
export { readReceipt, readReceiptAgain, type ReadAgain, type ReadOutcome } from "./receipts-reading";
export { saveReceipt, type SaveReceiptInput } from "./receipts-save";
export { deleteReceipt, putBackReceipt, setReceiptPaidBy } from "./receipts-row-actions";
export { getReceiptFile, type FileVariant } from "./receipts-files";
export { deleteFilter, listSavedFilters, saveFilter } from "./receipts-saved-filters";
