import { eq } from "drizzle-orm";
import type { Db, Tx } from "../platform/db";
import { DEFAULT_RATE_CHECK_MONTHS, type ReceiptsOpenTo } from "./model";
import { receiptSettings } from "./schema";

export type ReceiptSettings = { openTo: ReceiptsOpenTo; rateCheckedOn: string | null; rateCheckMonths: number };

/** With no row yet: closed to everyone, the rate never checked. */
export async function readReceiptSettings(db: Db | Tx): Promise<ReceiptSettings> {
  const [row] = await db
    .select({ openTo: receiptSettings.openTo, rateCheckedOn: receiptSettings.rateCheckedOn, rateCheckMonths: receiptSettings.rateCheckMonths })
    .from(receiptSettings)
    .where(eq(receiptSettings.id, 1));
  return row ?? { openTo: "nobody", rateCheckedOn: null, rateCheckMonths: DEFAULT_RATE_CHECK_MONTHS };
}

export async function saveReceiptSettingsTx(tx: Tx, patch: Partial<ReceiptSettings>, updatedBy: string): Promise<void> {
  const set = { ...patch, updatedBy, updatedAt: new Date() };
  await tx
    .insert(receiptSettings)
    .values({ id: 1, ...set })
    .onConflictDoUpdate({ target: receiptSettings.id, set });
}
