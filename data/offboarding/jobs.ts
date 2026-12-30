// Who holds Office, Tech and Payroll. Each `…Tx` takes an open transaction and checks no permission.

import { eq } from "drizzle-orm";
import { user } from "@/data/core/schema";
import { HiringInputError } from "@/data/hiring/errors";
import type { Tx } from "@/data/platform/db";
import { staffJob } from "./schema";
import { jobs, type Job } from "./step-kinds";

export const HOLDER_GONE = "Choose an active staff member.";

/** `userId` is kept when their access is turned off, so turning it back on puts them back. */
export type JobHolder = { job: Job; userId: string | null; name: string | null; active: boolean };

export async function listJobsTx(tx: Tx): Promise<JobHolder[]> {
  const rows = await tx.select({ job: staffJob.job, userId: staffJob.userId, name: user.name, active: user.active }).from(staffJob).leftJoin(user, eq(user.id, staffJob.userId));
  const held = new Map(rows.map((r) => [r.job, r]));
  return jobs.map((job) => {
    const row = held.get(job);
    return { job, userId: row?.userId ?? null, name: row?.name ?? null, active: row?.active ?? false };
  });
}

/** Each job's holder who can do it now. A job with nobody, or with someone whose access is off, is not in the map. */
export async function jobHoldersTx(tx: Tx): Promise<Map<Job, string>> {
  return new Map((await listJobsTx(tx)).flatMap((j) => (j.userId && j.active ? [[j.job, j.userId] as const] : [])));
}

export async function setJobTx(tx: Tx, actorUserId: string, job: Job, userId: string | null): Promise<void> {
  if (userId) {
    const [found] = await tx.select({ active: user.active }).from(user).where(eq(user.id, userId));
    if (!found?.active) throw new HiringInputError("invalid_input", HOLDER_GONE, { userId: HOLDER_GONE });
  }
  const values = { userId, updatedBy: actorUserId, updatedAt: new Date() };
  await tx.insert(staffJob).values({ job, ...values }).onConflictDoUpdate({ target: staffJob.job, set: values });
}
