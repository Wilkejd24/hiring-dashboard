import { fail, ok, type ActionResult } from "@/data/core/result";
import { listJobsTx, setJobTx, type JobHolder } from "@/data/offboarding/jobs";
import { isJob } from "@/data/offboarding/step-kinds";
import { getDb } from "@/data/platform/db";
import * as z from "zod";
import { assertAccess, withAccess, type Actor } from "./index";
import { hiringResult, permissionFirst } from "./roles";

/** Story 26.2: Office, Tech and Payroll. `onboarding.manage` only; a change is logged with the job and the ids. */

export type { JobHolder };

const PERMISSION = "onboarding.manage" as const;
const ACTION = "staff_job.updated";

export async function listStaffJobs(actor: Actor | null): Promise<JobHolder[]> {
  await assertAccess(actor, { permission: PERMISSION, action: "staff_job.listed", record: { type: "staff_job" } });
  return getDb().transaction((tx) => listJobsTx(tx));
}

export async function setStaffJob(actor: Actor | null, job: string, userId: string | null): Promise<ActionResult<null>> {
  const refused = await permissionFirst<null>(actor, PERMISSION, ACTION, { type: "staff_job" });
  if (refused) return refused;
  if (!isJob(job)) return fail("invalid_input", "Choose a job.");
  if (userId !== null && !z.uuid().safeParse(userId).success) return fail("invalid_input", "Choose a staff member.");
  try {
    await withAccess(actor, { permission: PERMISSION, action: ACTION, record: { type: "staff_job" }, details: { job, userId } }, async (tx, a) => {
      await setJobTx(tx, a.userId, job, userId);
      return true;
    });
    return ok(null);
  } catch (error) {
    return hiringResult(error);
  }
}
