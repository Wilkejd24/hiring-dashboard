/**
 * How often one person may ask the map services for something (story 21.3, the old app's cap): 60 a minute. And how
 * often they may email a report (story 21.11): 20 an hour. Counted in `intake_attempt` so it holds across Workers, as
 * sign-in links are. The key is an HMAC, so no id is stored.
 */
import { and, count, eq, gte, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { intakeAttempt } from "../hiring/schema";
import { intakeKeyHash } from "../hiring/intake-rate-limits";
import type { Db } from "../platform/db";

export const SEARCH_PER_MINUTE = 60;
export const REPORT_EMAILS_PER_HOUR = 20;
/** The table's kinds are fixed by a check; this one is shared, and the key's own prefix keeps the counts apart. */
const KIND = "refused" as const;

/** Counts this request and says whether it may go ahead. */
async function take(db: Db, what: string, userId: string, most: number, withinMs: number, now: Date): Promise<boolean> {
  const hash = await intakeKeyHash(`${what}:${userId}`);
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`${what}:${hash}`}, 0))`);
    const [row] = await tx
      .select({ n: count() })
      .from(intakeAttempt)
      .where(and(eq(intakeAttempt.kind, KIND), eq(intakeAttempt.keyHash, hash), gte(intakeAttempt.createdAt, new Date(now.getTime() - withinMs))));
    if (Number(row?.n ?? 0) >= most) return false;
    await tx.insert(intakeAttempt).values({ id: uuidv7(), kind: KIND, keyHash: hash, createdAt: now });
    return true;
  });
}

export const takePlaceRequest = (db: Db, userId: string, now: Date = new Date()) => take(db, "receipt-place-search", userId, SEARCH_PER_MINUTE, 60_000, now);
export const takeReportEmail = (db: Db, userId: string, now: Date = new Date()) => take(db, "receipt-report-email", userId, REPORT_EMAILS_PER_HOUR, 60 * 60_000, now);
