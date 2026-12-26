// What staff see of the new hire's submissions.

import { and, asc, eq, isNull } from "drizzle-orm";
import { document } from "@/data/core/schema";
import type { Tx } from "@/data/platform/db";
import { applicationIdSchema } from "./candidates";
import { openDetails, type NewHireDetails } from "./new-hire-details-seal";
import * as schema from "./schema";

/** What staff with `onboarding.manage` see of the new hire's submissions (E08-REQ-44). */
export type Submissions = {
  onboardingId: string;
  details: { submittedAt: Date; updatedAt: Date; values: NewHireDetails | null } | null;
  acknowledged: { taskId: string; acknowledgedAt: Date }[];
  uploads: { taskId: string; documentId: string; fileName: string }[];
};

/** E08-REQ-44: the submissions of one application's onboarding, details opened. The caller has checked `onboarding.manage` and records the read. */
export async function submissionsTx(tx: Tx, applicationId: string): Promise<Submissions | null> {
  if (!applicationIdSchema.safeParse(applicationId).success) return null;
  const [ob] = await tx.select({ id: schema.onboarding.id }).from(schema.onboarding).where(eq(schema.onboarding.applicationId, applicationId));
  if (!ob) return null;
  const [row] = await tx
    .select({ sealed: schema.newHireDetails.sealed, submittedAt: schema.newHireDetails.submittedAt, updatedAt: schema.newHireDetails.updatedAt })
    .from(schema.newHireDetails)
    .where(eq(schema.newHireDetails.onboardingId, ob.id));
  const tasks = await tx
    .select({ id: schema.onboardingTask.id, acknowledgedAt: schema.onboardingTask.acknowledgedAt, documentId: schema.onboardingTask.documentId, fileName: document.fileName })
    .from(schema.onboardingTask)
    .leftJoin(document, and(eq(document.id, schema.onboardingTask.documentId), isNull(document.removedAt)))
    .where(eq(schema.onboardingTask.onboardingId, ob.id))
    .orderBy(asc(schema.onboardingTask.position));
  return {
    onboardingId: ob.id,
    details: row ? { submittedAt: row.submittedAt, updatedAt: row.updatedAt, values: await openDetails(row.sealed, ob.id) } : null,
    acknowledged: tasks.filter((t) => t.acknowledgedAt).map((t) => ({ taskId: t.id, acknowledgedAt: t.acknowledgedAt as Date })),
    uploads: tasks.filter((t) => t.documentId && t.fileName).map((t) => ({ taskId: t.id, documentId: t.documentId as string, fileName: t.fileName as string })),
  };
}
