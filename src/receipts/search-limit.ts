/**
 * How often one person may ask the map services for something (story 21.3, the old app's cap): 60 a minute, counted in
 * `intake_attempt` so it holds across Workers, as sign-in links are. The key is an HMAC, so no id is stored.
 */
import { and, count, eq, gte, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { intakeAttempt } from "../hiring/schema";
import { intakeKeyHash } from "../hiring/intake";
import type { Db } from "../platform/db";

export const SEARCH_PER_MINUTE = 60;
/** The table's kinds are fixed by a check; this one is shared, and the key's own prefix keeps the counts apart. */
const KIND = "refused" as const;

/** Counts this request and says whether it may go ahead. */
export async function takePlaceRequest(db: Db, userId: string, now: Date = new Date()): Promise<boolean> {
  const hash = await intakeKeyHash(`receipt-place-search:${userId}`);
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`receipt_place:${hash}`}, 0))`);
    const [row] = await tx
      .select({ n: count() })
      .from(intakeAttempt)
      .where(and(eq(intakeAttempt.kind, KIND), eq(intakeAttempt.keyHash, hash), gte(intakeAttempt.createdAt, new Date(now.getTime() - 60_000))));
    if (Number(row?.n ?? 0) >= SEARCH_PER_MINUTE) return false;
    await tx.insert(intakeAttempt).values({ id: uuidv7(), kind: KIND, keyHash: hash, createdAt: now });
    return true;
  });
}
