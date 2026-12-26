import { desc, eq, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import type { Db, Tx } from "../platform/db";
import { rangesOverlap, type Rate } from "./mileage";
import { receiptMileageRate } from "./schema";

/** Every rate, latest first. */
export async function listRates(db: Db | Tx): Promise<Rate[]> {
  return db
    .select({ id: receiptMileageRate.id, startsOn: receiptMileageRate.startsOn, endsOn: receiptMileageRate.endsOn, rate: receiptMileageRate.rate })
    .from(receiptMileageRate)
    .orderBy(desc(receiptMileageRate.startsOn));
}

export type RateInput = { from: string; to: string | null; rate: number };
export type SaveRateResult = { id: string } | { overlaps: Rate } | { missing: true };

/**
 * Adds a rate, or changes the one with `id`. Writers queue on a lock, so the overlap named is the true one; the
 * database's own constraint refuses an overlap whatever happens.
 */
export async function saveRateTx(tx: Tx, id: string | null, input: RateInput): Promise<SaveRateResult> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('receipt_mileage_rate', 0))`);
  const rates = await listRates(tx);
  const clash = rates.find((r) => r.id !== id && rangesOverlap(input, { from: r.startsOn, to: r.endsOn }));
  if (clash) return { overlaps: clash };
  const values = { startsOn: input.from, endsOn: input.to, rate: input.rate };
  if (id === null) {
    const made = uuidv7();
    await tx.insert(receiptMileageRate).values({ id: made, ...values });
    return { id: made };
  }
  const changed = await tx
    .update(receiptMileageRate)
    .set({ ...values, updatedAt: new Date() })
    .where(eq(receiptMileageRate.id, id))
    .returning({ id: receiptMileageRate.id });
  return changed.length ? { id } : { missing: true };
}
