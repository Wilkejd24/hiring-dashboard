// What feedback and votes both need before writing: the locked application row and the refusal of a future date.

import { eq } from "drizzle-orm";
import { churchDate } from "@/data/core/church-date";
import type { Tx } from "@/data/platform/db";
import { applicationIdSchema } from "./candidates";
import { HiringInputError } from "./errors";
import * as schema from "./schema";

/**
 * Committee feedback and the committee and consistory votes (E03-REQ-37..50,
 * AD-29, story 3.4). Each `…Tx` operation takes an open transaction and checks
 * no app-role permission: callers reach them through `data/access/committee.ts`.
 * Each write appends its history entry in the same transaction (AD-15); the
 * entries hold ids and enum values only, never feedback text, sources, notes or
 * reasons (AD-30). Votes are append-only: a correction is a new row, and the
 * newest row per body is the current vote. No vote changes the application's
 * stage or outcome: the profile only offers the matching move (E03-REQ-47).
 * Dates are church calendar dates (`YYYY-MM-DD`, America/Chicago).
 */

export const FUTURE_DATE = "Choose today or an earlier date.";

export function refuseFutureDate(field: string, isoDate: string, now: Date) {
  if (isoDate > churchDate(now)) throw new HiringInputError("invalid_input", FUTURE_DATE, { [field]: FUTURE_DATE });
}

/** The application row, locked for the change. Null when unknown. */
export async function lockApplicationTx(tx: Tx, applicationId: string) {
  if (!applicationIdSchema.safeParse(applicationId).success) return null;
  const [app] = await tx
    .select({ id: schema.application.id, roleId: schema.application.roleId, outcome: schema.application.outcome })
    .from(schema.application)
    .where(eq(schema.application.id, applicationId))
    .for("update");
  return app ?? null;
}
