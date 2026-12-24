import { sql } from "drizzle-orm";
import { user } from "@/src/core/schema";
import { getDb, type Db, type Tx } from "@/src/platform/db";
import type { ReceiptsOpenTo } from "@/src/receipts/model";
import { receiptSettings } from "@/src/receipts/schema";

/**
 * Story 21.10: Finance is in use while at least one active person has finance access. Asked here and nowhere else.
 * While it is not, no page mentions finance or being paid back; nothing in the data changes. Like who the module is open
 * to, it names nobody, needs no permission and records nothing.
 */
const held = sql`exists (select 1 from ${user} where ${user.active} and ${user.financeAccess})`;

export async function financeInUseTx(db: Db | Tx): Promise<boolean> {
  const { rows } = await db.execute<{ in_use: boolean }>(sql`select ${held} as in_use`);
  return rows[0]!.in_use;
}

/** What the menu, Home and the module's pages follow, in one query. */
export async function getReceiptsNow(): Promise<{ openTo: ReceiptsOpenTo; financeInUse: boolean }> {
  const { rows } = await getDb().execute<{ open_to: ReceiptsOpenTo | null; in_use: boolean }>(
    sql`select (select ${receiptSettings.openTo} from ${receiptSettings} where ${receiptSettings.id} = 1) as open_to, ${held} as in_use`,
  );
  return { openTo: rows[0]!.open_to ?? "nobody", financeInUse: rows[0]!.in_use };
}
