// The limits on share link requests: names and opens counted per hour, and the guessing throttle.

import { and, count, desc, eq, gte, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import type { Tx } from "@/data/platform/db";
import * as schema from "./schema";

/** AD-28: unknown tokens per address hash in the window before the address is refused. */
export const SHARE_LINK_MISS_LIMIT = 20;
/** AD-28: the miss window, and how long the address is then refused. */
export const SHARE_LINK_MISS_WINDOW_MS = 10 * 60 * 1000;

/** Names one network address may give on one link in an hour (kind `share_link_name`). */
export const NAMES_PER_ADDRESS_PER_HOUR = 10;
export const NAME_LIMIT_MESSAGE = "Too many names from this network. Try again later.";
/** `share_link.opened` events recorded per address per link in an hour (kind `share_link_open`). */
export const OPENS_RECORDED_PER_ADDRESS_PER_HOUR = 10;

/**
 * Counts one attempt of `kind` for `keyHash` when fewer than `limit` were
 * counted in the last hour, and returns true; returns false (nothing
 * written) at the limit. Serialized per key by an advisory lock. Rows are
 * pruned after 2 days by the cron tick.
 */
export async function countAttemptWithinHourTx(
  tx: Tx,
  kind: "share_link_name" | "share_link_open",
  keyHash: string,
  limit: number,
  now: Date = new Date(),
): Promise<boolean> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`${kind}:${keyHash}`}, 0))`);
  const [row] = await tx
    .select({ n: count() })
    .from(schema.intakeAttempt)
    .where(
      and(
        eq(schema.intakeAttempt.kind, kind),
        eq(schema.intakeAttempt.keyHash, keyHash),
        gte(schema.intakeAttempt.createdAt, new Date(now.getTime() - 60 * 60 * 1000)),
      ),
    );
  if (Number(row?.n ?? 0) >= limit) return false;
  await tx.insert(schema.intakeAttempt).values({ id: uuidv7(), kind, keyHash, createdAt: now });
  return true;
}

// ---- The guessing throttle (AD-28) ----

/**
 * True while the address is refused: it had 20 unknown tokens within 10
 * minutes, the last of them less than 10 minutes ago. Requests while refused
 * write nothing, so the newest miss is the one that crossed the limit.
 * Takes the address's advisory lock for the rest of the transaction.
 */
export async function addressThrottledTx(tx: Tx, addressKey: string, now: Date = new Date()): Promise<boolean> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`share-miss:${addressKey}`}, 0))`);
  const recent = await tx
    .select({ createdAt: schema.intakeAttempt.createdAt })
    .from(schema.intakeAttempt)
    .where(
      and(
        eq(schema.intakeAttempt.kind, "share_link_miss"),
        eq(schema.intakeAttempt.keyHash, addressKey),
        gte(schema.intakeAttempt.createdAt, new Date(now.getTime() - 2 * SHARE_LINK_MISS_WINDOW_MS)),
      ),
    )
    .orderBy(desc(schema.intakeAttempt.createdAt))
    .limit(SHARE_LINK_MISS_LIMIT);
  if (recent.length < SHARE_LINK_MISS_LIMIT) return false;
  const newest = recent[0].createdAt.getTime();
  const oldest = recent[recent.length - 1].createdAt.getTime();
  return newest - oldest <= SHARE_LINK_MISS_WINDOW_MS && now.getTime() - newest < SHARE_LINK_MISS_WINDOW_MS;
}

/**
 * AD-28: counts one unknown token (an `intake_attempt` row of kind
 * `share_link_miss`, pruned after 2 days by the cron tick). Returns true when
 * this miss crossed the limit (the caller writes one `share_link.throttled`).
 */
export async function recordMissTx(tx: Tx, addressKey: string, now: Date = new Date()): Promise<boolean> {
  await tx.insert(schema.intakeAttempt).values({ id: uuidv7(), kind: "share_link_miss", keyHash: addressKey, createdAt: now });
  return addressThrottledTx(tx, addressKey, now);
}
