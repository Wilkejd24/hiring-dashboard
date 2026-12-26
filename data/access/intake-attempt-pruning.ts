// The cron tick's clearing of old intake attempts.

import { errorFields } from "@/data/core/log";
import { pruneAttemptsTx } from "@/data/hiring/intake-rate-limits";
import { getDb } from "@/data/platform/db";
import { INTAKE_PRUNE_ACTOR, recordSystemEvent } from "./index";

/**
 * The cron tick (AD-E4-4): deletes intake attempt rows older than 2 days as
 * the `system` actor. Records `intake_attempt.pruned` with the count when
 * any were deleted. Never throws.
 */
export async function pruneIntakeAttempts(now: Date = new Date()): Promise<number> {
  try {
    return await getDb().transaction(async (tx) => {
      const n = await pruneAttemptsTx(tx, now);
      if (n > 0) {
        await recordSystemEvent(tx, INTAKE_PRUNE_ACTOR, { action: "intake_attempt.pruned", record: { type: "intake_attempt", id: null }, details: { count: n } });
      }
      return n;
    });
  } catch (error) {
    console.error("intake_prune.failed", errorFields(error));
    return 0;
  }
}
