/** What a receipt of the old app becomes, with its splits and lines. */

import { type PaidBy, type ReadingState, type ReceiptState } from "../model";
import { formatCents } from "../money";
import { type OldReceipt } from "./wire";
import { day, INT_MAX, time } from "./map-values";

/** How a problem names a receipt. Shown on the screen only, never logged. */
export function receiptName(r: Pick<OldReceipt, "vendor" | "date" | "totalCents">): string {
  const amount = r.totalCents === null ? "no total" : formatCents(Math.round(r.totalCents));
  return `${r.vendor.trim() || "Receipt with no vendor"} (${r.date ?? "no date"}, ${amount})`;
}

export type MovedReceipt = {
  oldId: string;
  name: string;
  vendor: string;
  vendorNormalized: string;
  date: string | null;
  subtotalCents: number | null;
  taxCents: number | null;
  tipCents: number | null;
  totalCents: number | null;
  currency: string;
  paymentMethod: string | null;
  cardLast4: string | null;
  purpose: string;
  paidBy: PaidBy;
  state: ReceiptState;
  readingState: ReadingState;
  confidence: Record<string, unknown> | null;
  flags: unknown[] | null;
  draft: boolean;
  handedInAt: Date | null;
  finishedAt: Date | null;
  exportedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export type MovedSplit = { accountId: string | null; amountCents: number | null; note: string | null };
export type MovedLine = { description: string; quantity: number | null; amountCents: number | null };

/** `accountFor` gives the portal's account for an old one, or null when it cannot move. */
export function mapReceipt(r: OldReceipt, accountFor: (oldId: string) => string | null, now: Date = new Date()): { row: MovedReceipt; splits: MovedSplit[]; lines: MovedLine[]; problems: string[] } {
  const name = receiptName(r);
  const problems: string[] = [];
  const say = (what: string) => problems.push(`${name}: ${what}`);

  const money = (value: number | null, label: string): number | null => {
    if (value === null) return null;
    if (!Number.isFinite(value) || Math.abs(value) > INT_MAX) {
      say(`the ${label} is too large to keep, so it moves with no ${label}.`);
      return null;
    }
    if (!Number.isInteger(value)) say(`the ${label} has part of a cent, so it is rounded to the cent.`);
    return Math.round(value);
  };

  const date = day(r.date);
  if (r.date && !date) say("the date is not a real date, so it moves with no date.");
  const card = r.cardLast4 && /^[0-9]{4}$/.test(r.cardLast4) ? r.cardLast4 : null;
  if (r.cardLast4 && !card) say("the card digits are not four numbers, so they are left out.");
  const currency = r.currency && /^[A-Z]{3}$/.test(r.currency) ? r.currency : "USD";
  if (currency !== "USD") say(`it is in ${currency}, and the portal shows amounts as dollars.`);

  const paidBy: PaidBy = r.reimbursable ? "own" : "church_card";
  const submitted = r.status === "submitted";
  const reimbursed = r.status === "reimbursed";
  if (!submitted && !reimbursed && r.status !== "unsubmitted") say("its status is not one the old app uses, so it moves as to hand in.");
  const state: ReceiptState = reimbursed ? (paidBy === "own" ? "paid_back" : "done") : submitted ? "handed_in" : "to_hand_in";
  const draft = r.draft && state === "to_hand_in";
  if (r.draft && !draft) say("it was unfinished but already handed in, so it moves as finished.");

  const createdAt = time(r.createdAt) ?? now;
  const changedAt = time(r.updatedAt) ?? createdAt;
  const handedInAt = state === "to_hand_in" ? null : (time(r.submittedAt) ?? time(r.reimbursedAt) ?? changedAt);
  const finishedAt = reimbursed ? (time(r.reimbursedAt) ?? changedAt) : null;

  const totalCents = money(r.totalCents, "total");
  if (state === "handed_in" && totalCents === null) say("it was handed in with no total, so Finance shows $0.00 for it.");

  const splits = r.splits.map((s) => {
    const accountId = s.accountId ? accountFor(s.accountId) : null;
    if (s.accountId && !accountId) say("one of its accounts cannot move, so that part has no account.");
    // The old app left a single account's amount empty; the portal stores the whole total there.
    const amountCents = r.splits.length === 1 ? totalCents : money(s.amountCents, "split amount");
    return { accountId, amountCents, note: s.note };
  });

  return {
    row: {
      oldId: r.id,
      name: r.name,
      vendor: r.vendor,
      vendorNormalized: r.vendorNormalized,
      date,
      subtotalCents: money(r.subtotalCents, "subtotal"),
      taxCents: money(r.taxCents, "tax"),
      tipCents: money(r.tipCents, "tip"),
      totalCents,
      currency,
      paymentMethod: r.paymentMethod,
      cardLast4: card,
      purpose: r.purpose,
      paidBy,
      state,
      // Never "pending" or "failed": the portal would send those to be read.
      readingState: r.readingStatus === "ok" ? "ok" : "skipped",
      confidence: r.confidence,
      flags: r.totalsDifferenceCents === null ? null : [{ totalsDifference: Math.round(r.totalsDifferenceCents), modelAccounts: [] }],
      draft,
      handedInAt,
      finishedAt,
      exportedAt: time(r.exportedAt),
      // Both the old creation time: a change made in the portal moves `updatedAt`, and only that.
      createdAt,
      updatedAt: createdAt,
    },
    splits,
    lines: r.lines.map((l) => ({ description: l.description, quantity: l.quantity, amountCents: money(l.amountCents, "line amount") })),
    problems,
  };
}
