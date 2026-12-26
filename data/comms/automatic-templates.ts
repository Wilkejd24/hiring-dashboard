import { eq } from "drizzle-orm";
import type { Tx } from "@/data/platform/db";
import { AUTO_EMAIL_KEYS, defaultTemplate, type AutoEmailKey } from "./automatic-emails/wording";
import * as schema from "./schema";

/**
 * Keeping the automatic emails' wording (one row per edited email; none means the default). Each `…Tx` takes an open
 * transaction and checks no permission: staff reach them through `data/access/automatic-emails.ts`, and the senders read
 * the override with `automaticTemplateTx`.
 */

export type AutomaticTemplateRow = { subject: string; body: string; updatedAt: Date };

/** The saved wording for `key`, or null when it was never edited (or reset): the sender then uses the default. */
export async function automaticTemplateTx(tx: Tx, key: AutoEmailKey): Promise<{ subject: string; body: string } | null> {
  const [row] = await tx.select({ subject: schema.automaticEmailTemplate.subject, body: schema.automaticEmailTemplate.body }).from(schema.automaticEmailTemplate).where(eq(schema.automaticEmailTemplate.key, key));
  return row ?? null;
}

export type AutomaticEmailItem = { key: AutoEmailKey; subject: string; body: string; custom: boolean; updatedAt: string | null };

/** Every automatic email with its effective wording, in the fixed order. */
export async function listAutomaticTemplatesTx(tx: Tx): Promise<AutomaticEmailItem[]> {
  const rows = await tx.select().from(schema.automaticEmailTemplate);
  const byKey = new Map(rows.map((r) => [r.key, r]));
  return AUTO_EMAIL_KEYS.map((key) => {
    const row = byKey.get(key);
    return row
      ? { key, subject: row.subject, body: row.body, custom: true, updatedAt: row.updatedAt.toISOString() }
      : { key, ...defaultTemplate(key), custom: false, updatedAt: null };
  });
}

/** Saves (inserts or replaces) the wording for `key`. */
export async function saveAutomaticTemplateTx(tx: Tx, key: AutoEmailKey, userId: string, input: { subject: string; body: string }): Promise<AutomaticEmailItem> {
  const now = new Date();
  const values = { subject: input.subject.trim(), body: input.body.trim(), updatedBy: userId, updatedAt: now };
  await tx.insert(schema.automaticEmailTemplate).values({ key, ...values }).onConflictDoUpdate({ target: schema.automaticEmailTemplate.key, set: values });
  return { key, subject: values.subject, body: values.body, custom: true, updatedAt: now.toISOString() };
}

/** Back to the default: removes the saved wording. True when there was one. */
export async function resetAutomaticTemplateTx(tx: Tx, key: AutoEmailKey): Promise<boolean> {
  const gone = await tx.delete(schema.automaticEmailTemplate).where(eq(schema.automaticEmailTemplate.key, key)).returning({ key: schema.automaticEmailTemplate.key });
  return gone.length > 0;
}
