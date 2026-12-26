"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession } from "@/data/access";
import { bookInterview, cancelInterview, changeInterview, loadScheduleData, type Booked, type Cancelled, type Changed, type ScheduleData } from "@/data/access/interviews";
import { errorFields } from "@/data/core/log";
import { fail, type ActionResult } from "@/data/core/result";
import { requireStaffSession } from "@/data/identity/session";

/**
 * Epic 14, story 14.2: the Schedule interview dialog's two calls. The calls are
 * in `data/access/interviews.ts`; these only sign the request and refresh the page.
 */

const FAILED = "Couldn't schedule the interview. Check your connection and try again.";

/** What the dialog needs when it opens: settings, free/busy, staff. */
export async function loadScheduleDataAction(applicationId: string, exceptInterviewId?: string): Promise<ActionResult<ScheduleData>> {
  const who = actorFromSession(await requireStaffSession());
  try {
    return await loadScheduleData(who, applicationId, exceptInterviewId ?? null);
  } catch (error) {
    console.error("interview.load_failed", errorFields(error));
    return fail("save_failed", "Couldn't open the scheduler. Try again.");
  }
}

/** Book (E14-REQ-14, 16): the Google path, or `mode: "ics"` for emailed invites. */
export async function bookInterviewAction(applicationId: string, input: Record<string, unknown>): Promise<ActionResult<Booked>> {
  const who = actorFromSession(await requireStaffSession());
  try {
    const result = await bookInterview(who, applicationId, input);
    if (result.ok) revalidatePath("/", "layout");
    return result;
  } catch (error) {
    console.error("interview.book_failed", errorFields(error));
    return fail("save_failed", FAILED);
  }
}

/** Story 14.3 (E14-REQ-20): Change an interview. `notify` is "Let everyone know" for a title or note change. */
export async function changeInterviewAction(interviewId: string, input: Record<string, unknown>): Promise<ActionResult<Changed>> {
  const who = actorFromSession(await requireStaffSession());
  try {
    const result = await changeInterview(who, interviewId, input);
    if (result.ok) revalidatePath("/", "layout");
    return result;
  } catch (error) {
    console.error("interview.change_failed", errorFields(error));
    return fail("save_failed", "Couldn't save the change. Check your connection and try again.");
  }
}

/** Story 14.3 (E14-REQ-21): Cancel an interview, with an optional note to the candidate. */
export async function cancelInterviewAction(interviewId: string, note: string): Promise<ActionResult<Cancelled>> {
  const who = actorFromSession(await requireStaffSession());
  try {
    const result = await cancelInterview(who, interviewId, note);
    if (result.ok) revalidatePath("/", "layout");
    return result;
  } catch (error) {
    console.error("interview.cancel_failed", errorFields(error));
    return fail("save_failed", "Couldn't cancel the interview. Check your connection and try again.");
  }
}
