"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession } from "@/src/access";
import { markAnswerRead } from "@/src/access/onboarding-staff";
import { errorFields } from "@/src/core/log";
import { fail, type ActionResult } from "@/src/core/result";
import { requireStaffSession } from "@/src/identity/session";

/** Story 20.4: "Mark as read" under a new hire's answer. */
export async function markAnswerReadAction(input: { applicationId: string; question: string; answeredAt: string }): Promise<ActionResult<{ done: true }>> {
  const who = actorFromSession(await requireStaffSession());
  try {
    const result = await markAnswerRead(who, input);
    if (result.ok) revalidatePath("/", "layout");
    return result;
  } catch (error) {
    console.error("onboarding.answer_read_failed", errorFields(error));
    return fail("save_failed", "Couldn't save. Try again.");
  }
}
