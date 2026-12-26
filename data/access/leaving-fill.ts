/** Finance fills in what a departed person's receipt is missing, and opens its files. */

import { and, asc, eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import * as z from "zod";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { listAccounts, listChartYears } from "@/data/receipts/accounts";
import { pickChartYear, yearOfDate } from "@/data/receipts/chart-year";
import { toHandIn } from "@/data/receipts/hand-in";
import { formatCents, parseCents } from "@/data/receipts/money";
import { receipt, receiptFile, receiptSplit } from "@/data/receipts/schema";
import { withAccess, type Actor } from "./index";
import { departedTx, receiptsOpenTx, BACK, CLOSED } from "./leaving-departed";
import { isId } from "./receipts-hand-in-access";

const fillSchema = z.object({
  total: z.string().max(30).optional(),
  date: z.string().max(10).optional(),
  paidBy: z.enum(["own", "church_card"]).optional(),
  /** Empty: keep the accounts it is split across. */
  accountId: z.union([z.uuid(), z.literal("")]),
});
export type FillInput = z.infer<typeof fillSchema>;

const isDay = (d: string) => z.iso.date().safeParse(d).success && d >= "2000-01-01" && d <= "2100-12-31";

/**
 * Finance fills in what keeps a departed person's receipt from being handed in: its account, or, for one never
 * checked, its date, total, who paid and account. Nothing else about it, and nothing that is already ready.
 */
export async function fillLeftReceipt(actor: Actor | null, userId: string, receiptId: string, input: unknown): Promise<ActionResult<{ id: string }>> {
  const gone = () => fail<{ id: string }>("not_found", "This receipt was not found. Reload the page.");
  const parsed = fillSchema.safeParse(input);
  if (!parsed.success || !isId(userId) || !isId(receiptId)) return gone();
  const v = parsed.data;
  type Done = ActionResult<{ id: string; changed: string[] }>;
  const done = await withAccess<Done | null>(
    actor,
    {
      permission: "receipts.finance",
      action: "receipt.filled_in",
      allowedAction: (r) => (r.ok ? "receipt.filled_in" : "receipt.filled_in_refused"),
      record: { type: "receipt", id: receiptId },
      details: (r) => (r.ok ? { ownerId: userId, changed: r.data.changed } : { ownerId: userId, reason: r.error.code }),
    },
    async (tx, a) => {
      if (!(await receiptsOpenTx(tx, a))) return null;
      if (!(await departedTx(tx, userId))) return fail("active", BACK);
      const [row] = await tx.select().from(receipt).where(and(eq(receipt.id, receiptId), eq(receipt.ownerId, userId))).for("update");
      if (!row) return fail("not_found", "This receipt was not found. Reload the page.");
      if (row.state !== "to_hand_in") return fail("handed_in", "This receipt has been handed in, so it cannot change.");
      const splits = await tx.select().from(receiptSplit).where(eq(receiptSplit.receiptId, receiptId)).orderBy(asc(receiptSplit.position));
      const view = (await toHandIn(tx, userId)).receipts.find((r) => r.id === receiptId)!;
      if (!view.problem) return fail("ready", "Nothing is missing on this receipt.");

      const unchecked = view.problem === "check";
      const date = unchecked ? (v.date ?? row.date ?? "").trim() : row.date!;
      if (!isDay(date)) return fail("invalid", "Enter the date on the receipt.");
      const total = unchecked ? (v.total === undefined ? row.totalCents : parseCents(v.total)) : row.totalCents;
      if (total === null || Math.abs(total) > 100_000_000) return fail("invalid", "Enter the total, like 42.10.");
      const paidBy = unchecked ? (v.paidBy ?? row.paidBy) : row.paidBy;

      const year = pickChartYear((await listChartYears(tx)).map((y) => y.year), yearOfDate(date));
      const chart = year === null ? [] : await listAccounts(tx, year);
      let accounts = false;
      if (v.accountId) {
        if (!chart.some((c) => c.id === v.accountId && !c.retired)) return fail("invalid", `Choose an account from the ${year ?? ""} chart.`);
        accounts = splits.length !== 1 || splits[0]!.accountId !== v.accountId || splits[0]!.amountCents !== total;
        if (accounts) {
          await tx.delete(receiptSplit).where(eq(receiptSplit.receiptId, receiptId));
          await tx.insert(receiptSplit).values({ id: uuidv7(), receiptId, accountId: v.accountId, amountCents: total, position: 0 });
        }
      } else {
        // Keeping the split: every part needs an account, and the parts still make the total.
        const whole = splits.length > 0 && splits.every((p) => chart.some((c) => c.id === p.accountId));
        const sum = splits.reduce((n, p) => n + (p.amountCents ?? 0), 0);
        if (!whole) return fail("invalid", "Choose an account.");
        if (splits.length > 1 && sum !== total) return fail("invalid", `The split adds up to ${formatCents(sum)}. Choose one account for the whole total.`);
        if (splits.length === 1 && sum !== total) {
          await tx.update(receiptSplit).set({ amountCents: total }).where(eq(receiptSplit.id, splits[0]!.id));
          accounts = true;
        }
      }

      const changed = [date !== row.date && "date", total !== row.totalCents && "total", paidBy !== row.paidBy && "paidBy", accounts && "account", row.draft && "checked"].filter((c): c is string => !!c);
      await tx
        .update(receipt)
        .set({ date, totalCents: total, paidBy, draft: false, readingState: row.readingState === "pending" ? "skipped" : row.readingState, updatedAt: new Date() })
        .where(eq(receipt.id, receiptId));
      return ok({ id: receiptId, changed });
    },
  );
  if (!done) return fail("not_found", CLOSED);
  return done.ok ? ok({ id: receiptId }) : done;
}

/** A file of a departed person's receipt that is not handed in, for finance only. */
export async function findLeftFile(actor: Actor | null, fileId: string) {
  if (!isId(fileId)) return null;
  return withAccess(actor, { permission: "receipts.finance", action: "receipt_file.left_viewed", record: { type: "receipt_file", id: fileId } }, async (tx, a) => {
    if (!(await receiptsOpenTx(tx, a))) return null;
    const [row] = await tx
      .select({ file: receiptFile, ownerId: receipt.ownerId })
      .from(receiptFile)
      .innerJoin(receipt, eq(receipt.id, receiptFile.receiptId))
      .where(and(eq(receiptFile.id, fileId), eq(receipt.state, "to_hand_in")));
    return row && (await departedTx(tx, row.ownerId)) ? row.file : null;
  });
}
