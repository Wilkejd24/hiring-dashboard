import { eq } from "drizzle-orm";
import type { Db, Tx } from "../platform/db";
import { DEFAULT_RATE_CHECK_MONTHS, type ReceiptsOpenTo } from "./model";
import type { ReportEmails } from "./report-emails";
import { receiptPerson, receiptSettings } from "./schema";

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

export async function readChurchReportEmails(db: Db | Tx): Promise<string[] | null> {
  const [row] = await db.select({ emails: receiptSettings.reportEmails }).from(receiptSettings).where(eq(receiptSettings.id, 1));
  return row?.emails ?? null;
}

export async function readReportEmails(db: Db | Tx, userId: string): Promise<ReportEmails> {
  const [mine] = await db.select({ emails: receiptPerson.reportEmails }).from(receiptPerson).where(eq(receiptPerson.userId, userId));
  return { own: mine?.emails ?? null, church: await readChurchReportEmails(db) };
}

export async function saveMyReportEmailsTx(tx: Tx, userId: string, emails: string[] | null): Promise<void> {
  const set = { reportEmails: emails, updatedAt: new Date() };
  await tx.insert(receiptPerson).values({ userId, ...set }).onConflictDoUpdate({ target: receiptPerson.userId, set });
}

/** With no settings row yet the module stays open to nobody, the column's default. */
export async function saveChurchReportEmailsTx(tx: Tx, emails: string[] | null, updatedBy: string): Promise<void> {
  const set = { reportEmails: emails, updatedBy, updatedAt: new Date() };
  await tx.insert(receiptSettings).values({ id: 1, ...set }).onConflictDoUpdate({ target: receiptSettings.id, set });
}
