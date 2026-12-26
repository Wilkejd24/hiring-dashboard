/** Saving what the person typed on the check page: the checks, the split and what suggestions learn from. */

import { and, eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import * as z from "zod";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { listAccounts, listChartYears } from "@/data/receipts/accounts";
import { pickChartYear, yearOfDate } from "@/data/receipts/chart-year";
import { isDate } from "@/data/receipts/mileage";
import { PAYMENT_MAX, PURPOSE_MAX, SPLIT_MAX, VENDOR_MAX, type PaidBy } from "@/data/receipts/model";
import { formatCents, parseCents } from "@/data/receipts/money";
import { cents } from "@/data/receipts/reading";
import { receipt, receiptAccountChoice, receiptSplit } from "@/data/receipts/schema";
import { normalizeVendor } from "@/data/receipts/vendor";
import { type Actor } from "./index";
import { changeableTx, handInDetails, own, stateFor } from "./receipts-own";
import { isId } from "@/data/core/ids";

export type SaveReceiptInput = {
  vendor: string;
  date: string;
  total: string;
  tax: string;
  tip: string;
  paymentMethod: string;
  cardLast4: string;
  purpose: string;
  paidBy: PaidBy;
  /** None: the account waits. One: the whole total. Several: each with its amount. */
  splits: { accountId: string; amount: string }[];
  /** What the page suggested first, so a change of it is learned from. */
  suggestedAccountId: string | null;
};

const saveSchema = z.object({
  vendor: z.string().max(10_000),
  date: z.string().max(20),
  total: z.string().max(40),
  tax: z.string().max(40),
  tip: z.string().max(40),
  paymentMethod: z.string().max(1000),
  cardLast4: z.string().max(20),
  purpose: z.string().max(20_000),
  paidBy: z.enum(["own", "church_card"]),
  splits: z.array(z.object({ accountId: z.string().max(64), amount: z.string().max(40) })).max(100),
  suggestedAccountId: z.string().max(64).nullable(),
});

export async function saveReceipt(actor: Actor | null, id: string, input: SaveReceiptInput): Promise<ActionResult<{ id: string }>> {
  const gone = () => fail<{ id: string }>("not_found", "This receipt was not found.");
  const parsed = saveSchema.safeParse(input);
  if (!parsed.success || !isId(id)) return gone();
  const v = parsed.data;

  // Story 21.12: as the old app, nothing has to be filled in. What is filled in has to make sense.
  const fields: Record<string, string> = {};
  const vendor = v.vendor.trim();
  if (vendor.length > VENDOR_MAX) fields.vendor = `Use at most ${VENDOR_MAX} characters.`;
  const date = v.date.trim();
  if (date && (!isDate(date) || date < "2000-01-01" || date > "2100-12-31")) fields.date = "Enter the date on the receipt, or leave it empty.";
  const amount = (text: string) => (text.trim() ? cents(text) : null);
  const total = amount(v.total);
  if (v.total.trim() && total === null) fields.total = "Enter the total, like 42.10, or leave it empty.";
  const tax = amount(v.tax);
  if (v.tax.trim() && tax === null) fields.tax = "Enter an amount, or leave it empty.";
  const tip = amount(v.tip);
  if (v.tip.trim() && tip === null) fields.tip = "Enter an amount, or leave it empty.";
  if (v.paymentMethod.trim().length > PAYMENT_MAX) fields.paymentMethod = `Use at most ${PAYMENT_MAX} characters.`;
  const last4 = v.cardLast4.trim();
  if (last4 && !/^[0-9]{4}$/.test(last4)) fields.cardLast4 = "Enter the last 4 digits only.";
  const purpose = v.purpose.trim();
  if (purpose.length > PURPOSE_MAX) fields.purpose = `Use at most ${PURPOSE_MAX} characters.`;

  const parts = v.splits.filter((s) => s.accountId || (v.splits.length > 1 && s.amount.trim()));
  if (parts.length > SPLIT_MAX) fields.splits = `Use at most ${SPLIT_MAX} parts.`;
  else if (v.splits.length > 1 && total === null) fields.total ??= "Enter the total to split it.";
  else if (v.splits.length > 1 && total !== null) {
    const amounts = v.splits.map((s) => (s.amount.trim() ? parseCents(s.amount) : null));
    if (v.splits.some((s) => !s.accountId) || amounts.some((a) => a === null)) fields.splits = "Choose an account and enter an amount for each part.";
    else if (new Set(v.splits.map((s) => s.accountId)).size !== v.splits.length) fields.splits = "Each account can appear only once in a split.";
    else {
      const sum = amounts.reduce<number>((a, b) => a + (b ?? 0), 0);
      if (sum !== total) fields.splits = `The split adds up to ${formatCents(sum)} but the total is ${formatCents(total)}.`;
    }
  }
  const invalid = () => fail<{ id: string }>("invalid", "Check the fields marked below.", fields);
  if (Object.keys(fields).length) return invalid();

  const result = await own<ActionResult<{ id: string }> & { as?: string; handInId?: string | null }>(actor, "receipt.saved", id, async (tx, a) => {
    const found = await changeableTx(tx, a, id);
    if (!found) return null;
    const { row } = found;
    if (found.locked) return fail("handed_in", "This receipt has been handed in, so it cannot change.");
    if (found.handedIn) {
      // The hand-in's total is made of these.
      const missing: Record<string, string> = {};
      if (!date) missing.date = "It is handed in, so it needs a date.";
      if (total === null) missing.total = "It is handed in, so it needs a total.";
      if (Object.keys(missing).length) return fail("invalid", "Check the fields marked below.", missing);
    }
    const year = pickChartYear((await listChartYears(tx)).map((y) => y.year), yearOfDate(date));
    const chart = year === null ? [] : await listAccounts(tx, year);
    const had = await tx.select({ accountId: receiptSplit.accountId }).from(receiptSplit).where(eq(receiptSplit.receiptId, id));
    const usable = (accountId: string) => chart.some((c) => c.id === accountId && (!c.retired || had.some((h) => h.accountId === accountId)));
    if (!parts.every((p) => usable(p.accountId))) return fail("invalid", "Check the fields marked below.", { splits: `Choose an account from the ${year ?? ""} chart.` });

    const vendorNormalized = normalizeVendor(vendor);
    const saved = {
      vendor,
      vendorNormalized,
      name: vendor === row.vendor && row.name ? row.name : vendor,
      date: date || null,
      totalCents: total,
      taxCents: tax,
      tipCents: tip,
      paymentMethod: v.paymentMethod.trim() || null,
      cardLast4: last4 || null,
      purpose,
      paidBy: v.paidBy,
      state: stateFor(row.state, v.paidBy),
      draft: false,
      // A reading still waited for has nothing left to fill.
      readingState: row.readingState === "pending" ? ("skipped" as const) : row.readingState,
      updatedAt: new Date(),
    };
    await tx.update(receipt).set(saved).where(eq(receipt.id, id));
    await tx.delete(receiptSplit).where(eq(receiptSplit.receiptId, id));
    if (parts.length) {
      await tx.insert(receiptSplit).values(
        parts.map((p, position) => ({ id: uuidv7(), receiptId: id, accountId: p.accountId, amountCents: v.splits.length > 1 ? parseCents(p.amount) : total, position })),
      );
    }
    await tx.delete(receiptAccountChoice).where(and(eq(receiptAccountChoice.receiptId, id), eq(receiptAccountChoice.ownerId, a.userId)));
    if (vendorNormalized && parts.length) {
      const suggested = v.suggestedAccountId && chart.some((c) => c.id === v.suggestedAccountId) ? v.suggestedAccountId : null;
      await tx.insert(receiptAccountChoice).values(
        parts.map((p) => ({ id: uuidv7(), ownerId: a.userId, receiptId: id, vendorNormalized, suggestedAccountId: suggested, chosenAccountId: p.accountId })),
      );
    }
    return found.handedIn ? { ...ok({ id }), as: "receipt.corrected", handInId: found.handInId } : ok({ id });
  }, handInDetails);
  if (!result) return gone();
  return result.ok ? ok(result.data) : result;
}
