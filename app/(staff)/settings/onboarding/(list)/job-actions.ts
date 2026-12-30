"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession } from "@/data/access";
import { setStaffJob } from "@/data/access/staff-jobs";
import { errorFields } from "@/data/core/log";
import { fail, type ActionResult } from "@/data/core/result";
import { requireStaffSession } from "@/data/identity/session";
import { CONNECTION } from "@/components/forms/connection-error";

/** Story 26.2: names who holds Office, Tech or Payroll. An empty choice is nobody. */
export async function setStaffJobAction(job: string, userId: string): Promise<ActionResult<null>> {
  const actor = actorFromSession(await requireStaffSession());
  try {
    const result = await setStaffJob(actor, job, userId || null);
    if (result.ok) revalidatePath("/settings/onboarding", "layout");
    return result;
  } catch (error) {
    console.error("staff job action failed", errorFields(error));
    return fail("save_failed", CONNECTION);
  }
}
