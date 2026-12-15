"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession } from "@/src/access";
import { recordAssessment } from "@/src/access/assessments";
import { errorFields } from "@/src/core/log";
import { fail, ok, type ActionResult } from "@/src/core/result";
import { requireStaffSession } from "@/src/identity/session";

/** Story 4.4: the profile's Assessments card records or corrects one result (E04-REQ-35). */
export async function recordAssessmentAction(applicationId: string, assessment: string, fields: Record<string, string>): Promise<ActionResult<null>> {
  const actor = actorFromSession(await requireStaffSession());
  try {
    const result = await recordAssessment(actor, applicationId, { assessment, fields });
    if (!result.ok) return result;
    revalidatePath("/", "layout");
    return ok(null);
  } catch (error) {
    console.error("assessment record failed", errorFields(error));
    return fail("save_failed", "Couldn't save. Check your connection and try again.");
  }
}
