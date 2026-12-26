"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession } from "@/data/access";
import { recordAssessment } from "@/data/access/assessments";
import { errorFields } from "@/data/core/log";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { requireStaffSession } from "@/data/identity/session";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

/** Story 4.4: the profile's Assessments card records or corrects one result (E04-REQ-35). */
export async function recordAssessmentAction(
  applicationId: string,
  assessment: string,
  fields: Record<string, string>,
  corrects: string | null = null,
): Promise<ActionResult<null>> {
  const actor = actorFromSession(await requireStaffSession());
  try {
    const result = await recordAssessment(actor, applicationId, { assessment, fields, corrects });
    if (!result.ok) return result;
    revalidatePath(`/roles/${result.data.roleId}/applications/${result.data.applicationId}`);
    revalidatePath(`/roles/${result.data.roleId}`);
    return ok(null);
  } catch (error) {
    console.error("assessment record failed", errorFields(error));
    return fail("save_failed", COULD_NOT_SAVE);
  }
}
