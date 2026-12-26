import { and, eq, not, sql } from "drizzle-orm";
import { user } from "@/data/core/schema";
import { getDb, type Db, type Tx } from "@/data/platform/db";
import { whoCan } from "@/data/identity/who-can";

/**
 * Story 21.10: Finance is in use while at least one active person has finance access. Asked here and nowhere else.
 * While it is not, no page mentions finance or being paid back; nothing in the data changes. It names nobody, needs no permission and records nothing.
 */
const held = sql`exists (select 1 from ${user} where ${user.active} and ${whoCan("receipts.finance")})`;

export async function financeInUseTx(db: Db | Tx): Promise<boolean> {
  const { rows } = await db.execute<{ in_use: boolean }>(sql`select ${held} as in_use`);
  return rows[0]!.in_use;
}

export const financeInUse = (): Promise<boolean> => financeInUseTx(getDb());

/** Whether anyone besides the admins has receipts, so the module is past being set up. */
export async function othersUseReceipts(db: Db | Tx): Promise<boolean> {
  const [other] = await db.select({ id: user.id }).from(user).where(and(eq(user.active, true), whoCan("receipts.use"), not(whoCan("user.manage")))).limit(1);
  return !!other;
}
