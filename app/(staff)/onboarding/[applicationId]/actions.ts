"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession } from "@/data/access";
import { markAnswerRead } from "@/data/access/onboarding-staff";
import { errorFields } from "@/data/core/log";
import { fail, type ActionResult } from "@/data/core/result";
import { requireStaffSession } from "@/data/identity/session";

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
