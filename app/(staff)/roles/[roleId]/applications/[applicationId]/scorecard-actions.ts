"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { saveScorecard } from "@/data/access/scorecards";
import { errorFields } from "@/data/core/log";
import { fail } from "@/data/core/result";
import { requireStaffSession } from "@/data/identity/session";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

export async function saveScorecardAction(interviewId: string, input: unknown) {
  const actor = actorFromSession(await requireStaffSession());
  try {
    const result = await saveScorecard(actor, interviewId, input);
    if (result.ok) revalidatePath("/roles/[roleId]/applications/[applicationId]", "page");
    return result;
  } catch (error) {
    if (isAccessRefused(error)) return fail("forbidden", "You do not have permission to do that.");
    console.error("scorecard action failed", errorFields(error));
    return fail("save_failed", COULD_NOT_SAVE);
  }
}
