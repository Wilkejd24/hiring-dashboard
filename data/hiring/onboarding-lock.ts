// Locks one onboarding before it is changed.

import { eq } from "drizzle-orm";
import * as z from "zod";
import type { Tx } from "@/data/platform/db";
import { applicationIdSchema } from "./candidates";
import { HiringInputError } from "./errors";
import { ONBOARDING_NOT_ACTIVE, ONBOARDING_NOT_STARTED } from "./onboarding-model";
import * as schema from "./schema";

export type LockedOnboarding = {
  id: string;
  applicationId: string;
  startDate: string;
  status: string;
  roleId: string;
  outcome: string | null;
  worksWithMinors: boolean;
  welcomeSentAt: Date | null;
};

async function lockOnboardingWhere(tx: Tx, where: ReturnType<typeof eq>): Promise<LockedOnboarding | null> {
  const [row] = await tx
    .select({
      id: schema.onboarding.id,
      applicationId: schema.onboarding.applicationId,
      startDate: schema.onboarding.startDate,
      status: schema.onboarding.status,
      roleId: schema.application.roleId,
      outcome: schema.application.outcome,
      worksWithMinors: schema.role.worksWithMinors,
      welcomeSentAt: schema.onboarding.welcomeSentAt,
    })
    .from(schema.onboarding)
    .innerJoin(schema.application, eq(schema.application.id, schema.onboarding.applicationId))
    .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId))
    .where(where)
    .for("update", { of: schema.onboarding });
  return row ?? null;
}

export const lockByApplication = (tx: Tx, applicationId: string) =>
  applicationIdSchema.safeParse(applicationId).success ? lockOnboardingWhere(tx, eq(schema.onboarding.applicationId, applicationId)) : Promise.resolve(null);

/** The application a task belongs to; null for an unknown task. The access layer uses it for the archived check. */
export async function taskApplicationIdTx(tx: Tx, taskId: string): Promise<string | null> {
  if (!z.uuid().safeParse(taskId).success) return null;
  const [row] = await tx
    .select({ applicationId: schema.onboarding.applicationId })
    .from(schema.onboardingTask)
    .innerJoin(schema.onboarding, eq(schema.onboarding.id, schema.onboardingTask.onboardingId))
    .where(eq(schema.onboardingTask.id, taskId));
  return row?.applicationId ?? null;
}

export async function lockByTask(tx: Tx, taskId: string): Promise<{ ob: LockedOnboarding; task: typeof schema.onboardingTask.$inferSelect } | null> {
  if (!z.uuid().safeParse(taskId).success) return null;
  const [ref] = await tx.select({ onboardingId: schema.onboardingTask.onboardingId }).from(schema.onboardingTask).where(eq(schema.onboardingTask.id, taskId));
  if (!ref) return null;
  const ob = await lockOnboardingWhere(tx, eq(schema.onboarding.id, ref.onboardingId));
  if (!ob) return null;
  const [task] = await tx.select().from(schema.onboardingTask).where(eq(schema.onboardingTask.id, taskId));
  return task ? { ob, task } : null;
}

export function requireActive(ob: LockedOnboarding) {
  if (ob.outcome !== "hired") throw new HiringInputError("not_hired", "Only a hired application has onboarding.");
  if (ob.status === "not_started") throw new HiringInputError("onboarding_not_started", ONBOARDING_NOT_STARTED);
  if (ob.status !== "active") throw new HiringInputError("onboarding_not_active", ONBOARDING_NOT_ACTIVE);
}
