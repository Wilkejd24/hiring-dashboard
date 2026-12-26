/** The words and figures a row of My receipts is shown with. */

import type { ReceiptListRow } from "@/data/access/receipts-add";
import { formatCents } from "@/data/receipts/money";
import { shownState } from "@/data/receipts/model";
import { dayWords } from "@/components/receipts/words";

export type Tab = "to_hand_in" | "handed_in" | "paid_back";

export const tabOf = (r: ReceiptListRow, financeInUse: boolean): Tab => {
  const state = shownState(r.state, financeInUse);
  return state === "done" ? "paid_back" : state;
};
export const stateWords = (r: ReceiptListRow, financeInUse: boolean) => ({ to_hand_in: "Not handed in", handed_in: "Handed in", paid_back: "Paid back", done: "Done" })[shownState(r.state, financeInUse)];
export const accountWords = (r: ReceiptListRow) =>
  r.accounts.length === 0 ? null : r.accounts.length === 1 ? `${r.accounts[0]!.number} ${r.accounts[0]!.name}` : `Split: ${r.accounts.map((a) => a.number).join(", ")}`;
export const titleOf = (r: ReceiptListRow) => r.vendor || "Untitled";
export const subOf = (r: ReceiptListRow) => [dayWords(r.date), accountWords(r), r.handedInDay ? `handed in ${dayWords(r.handedInDay)}` : ""].filter(Boolean).join(" · ");
export const sum = (rows: ReceiptListRow[]) => rows.reduce((total, r) => total + (r.totalCents ?? 0), 0);
export const amount = (cents: number | null) => (cents === null ? "No total" : formatCents(cents));
