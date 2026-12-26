"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession } from "@/data/access";
import { answerRequest, type AnswerOutcome } from "@/data/access/interview-answers";
import { replaceInterviewer } from "@/data/access/interview-replace";
import { confirmRequestedInterview, type Confirmed } from "@/data/access/interview-confirm";
import { cancelOffer, type OfferCancelled } from "@/data/access/interview-offer-withdraw";
import { copySchedulingLink } from "@/data/access/interview-scheduling-link";
import { offerInterview, type Offered } from "@/data/access/interview-offers";
import { errorFields } from "@/data/core/log";
import { fail, type ActionResult } from "@/data/core/result";
import { requireStaffSession } from "@/data/identity/session";

/**
 * Epic 14, story 14.5: the offer calls of the profile (E14-REQ-40, 41, 45, 46). The calls are in
 * `data/access/interview-offers.ts`; these only sign the request and refresh the page.
 */

const FAILED = "Couldn't send the times. Check your connection and try again.";

/** Offers times (or new times for an Offered interview with `interviewId`) and emails the candidate. */
export async function offerInterviewAction(applicationId: string, input: Record<string, unknown>): Promise<ActionResult<Offered>> {
  const who = actorFromSession(await requireStaffSession());
  try {
    const result = await offerInterview(who, applicationId, input);
    if (result.ok) revalidatePath("/", "layout");
    return result;
  } catch (error) {
    console.error("interview.offer_failed", errorFields(error));
    return fail("save_failed", FAILED);
  }
}

/** Withdraws offered times; the candidate is told. */
export async function cancelOfferAction(interviewId: string, note: string): Promise<ActionResult<OfferCancelled>> {
  const who = actorFromSession(await requireStaffSession());
  try {
    const result = await cancelOffer(who, interviewId, note);
    if (result.ok) revalidatePath("/", "layout");
    return result;
  } catch (error) {
    console.error("interview.offer_cancel_failed", errorFields(error));
    return fail("save_failed", "Couldn't withdraw the times. Try again.");
  }
}

/** The candidate's personal scheduling link, for staff to paste into a text or an email. */
export async function copySchedulingLinkAction(interviewId: string): Promise<ActionResult<{ url: string }>> {
  const who = actorFromSession(await requireStaffSession());
  try {
    return await copySchedulingLink(who, interviewId);
  } catch (error) {
    console.error("interview.link_copy_failed", errorFields(error));
    return fail("save_failed", "Couldn't make the link. Try again.");
  }
}

/** Story 15.3: Confirm or "Doesn't work" for the signed-in interviewer, or for someone else by a scheduler. */
export async function answerRequestAction(interviewId: string, answer: "confirmed" | "declined", forUserId?: string): Promise<ActionResult<AnswerOutcome>> {
  const who = actorFromSession(await requireStaffSession());
  try {
    const result = await answerRequest(who, interviewId, answer === "declined" ? "declined" : "confirmed", { source: "card", forUserId });
    revalidatePath("/", "layout");
    return result;
  } catch (error) {
    console.error("interview.answer_failed", errorFields(error));
    return fail("save_failed", "Couldn't save the answer. Try again.");
  }
}

/** Story 15.3: a scheduler swaps one interviewer of a pending request for another. */
export async function replaceInterviewerAction(interviewId: string, outUserId: string, inUserId: string): Promise<ActionResult<{ applicationId: string }>> {
  const who = actorFromSession(await requireStaffSession());
  try {
    const result = await replaceInterviewer(who, interviewId, outUserId, inUserId);
    if (result.ok) revalidatePath("/", "layout");
    return result;
  } catch (error) {
    console.error("interview.replace_failed", errorFields(error));
    return fail("save_failed", "Couldn't replace them. Try again.");
  }
}

/** Confirms the candidate's requested time: books it as Book does and tells the candidate. */
export async function confirmRequestAction(interviewId: string, which?: "backup"): Promise<ActionResult<Confirmed>> {
  const who = actorFromSession(await requireStaffSession());
  try {
    const result = await confirmRequestedInterview(who, interviewId, { source: "card", which: which === "backup" ? "backup" : undefined });
    if (result.ok) revalidatePath("/", "layout");
    return result;
  } catch (error) {
    console.error("interview.confirm_failed", errorFields(error));
    return fail("save_failed", "Couldn't confirm. Try again.");
  }
}
