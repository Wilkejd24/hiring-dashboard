// What feedback and votes both need before writing: the locked application row and the refusal of a future date.

import { eq } from "drizzle-orm";
import { churchDate } from "@/src/core/church-date";
import type { Tx } from "@/src/platform/db";
import { applicationIdSchema } from "./candidates";
import { HiringInputError } from "./errors";
import * as schema from "./schema";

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
