"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession } from "@/data/access";
import { dismissInterviewAlert } from "@/data/access/interview-alerts";
import { errorFields } from "@/data/core/log";
import { fail, type ActionResult } from "@/data/core/result";
import { requireStaffSession } from "@/data/identity/session";

/** Epic 14, story 14.4 (E14-REQ-31): "Dismiss" on a "Changed in Google Calendar" item. */
export async function dismissInterviewAlertAction(interviewId: string): Promise<ActionResult<{ dismissed: true }>> {
  const who = actorFromSession(await requireStaffSession());
  try {
    const result = await dismissInterviewAlert(who, interviewId);
    if (result.ok) revalidatePath("/", "layout");
    return result;
  } catch (error) {
    console.error("interview.alert_dismiss_failed", errorFields(error));
    return fail("save_failed", "Couldn't dismiss that. Try again.");
  }
}
