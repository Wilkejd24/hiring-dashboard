"use server";

import { addPromotion } from "@/data/access/communications-promote";
import type { PlanInput } from "@/data/access/request-to-plan";
import { revalidatePath } from "next/cache";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { discardUpload } from "@/data/access/attachment-uploads";
import { addAttachments, removeAttachment } from "@/data/access/communications-attachments";
import { changeRequest, sendRequest, takeBackRequest } from "@/data/access/communications-asking";
import { declineRequest, markAnswersSeen } from "@/data/access/communications-requests";
import { sayYes, setJobDone, type YesInput } from "@/data/access/communications-answers";
import { askAfterYes, askTheAsker, settleChange, writeBack } from "@/data/access/communications-talk";
import { addJob, askForFacts, checkFacts, markSent, removeJob } from "@/data/access/communications-design";
import { saveBrief } from "@/data/access/communications-brief";
import { draftBrief } from "@/data/access/communications-brief-draft";
import type { AttachmentInput } from "@/data/communications/attachment-model";
import type { BriefValues, DraftQuestion, StoredDraft } from "@/data/communications/design";
import type { JobKind } from "@/data/communications/request";
import type { RequestInput } from "@/data/communications/model";
import { errorFields } from "@/data/core/log";
import { fail, type ActionResult } from "@/data/core/result";
import { requireStaffSession } from "@/data/identity/session";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

/** Server actions for requests (stories 22.3 and 22.5 to 22.7). */

/** `changes`: false for what only reads and answers, so the page a person is typing in is left as it is. */
async function run<T>(call: (actor: ReturnType<typeof actorFromSession>) => Promise<ActionResult<T>>, changes = true): Promise<ActionResult<T>> {
  const actor = actorFromSession(await requireStaffSession());
  try {
    const result = await call(actor);
    if (result.ok && changes) {
      revalidatePath("/communications", "layout");
      revalidatePath("/");
    }
    return result;
  } catch (error) {
    if (isAccessRefused(error)) return fail("forbidden", "You do not have permission to do that.");
    console.error("communications request action failed", errorFields(error));
    return fail("save_failed", COULD_NOT_SAVE);
  }
}

export async function sendRequestAction(input: RequestInput) {
  return run((actor) => sendRequest(actor, input));
}

export async function changeRequestAction(id: string, stamp: string, input: RequestInput) {
  return run((actor) => changeRequest(actor, id, stamp, input));
}

export async function takeBackRequestAction(id: string, stamp: string) {
  return run((actor) => takeBackRequest(actor, id, stamp));
}

export async function declineRequestAction(id: string, stamp: string, reason: string) {
  return run((actor) => declineRequest(actor, id, stamp, reason));
}

export async function markAnswersSeenAction(shown: { id: string; stamp: string }[]) {
  return run((actor) => markAnswersSeen(actor, shown));
}

export async function sayYesAction(id: string, stamp: string, input: YesInput) {
  return run((actor) => sayYes(actor, id, stamp, input));
}

export async function askTheAskerAction(id: string, stamp: string, question: string) {
  return run((actor) => askTheAsker(actor, id, stamp, question));
}

export async function writeBackAction(id: string, stamp: string, body: string) {
  return run((actor) => writeBack(actor, id, stamp, body));
}

export async function settleChangeAction(id: string, stamp: string, body: string) {
  return run((actor) => settleChange(actor, id, stamp, body));
}

export async function setJobDoneAction(jobId: string, input: { done: boolean; link: string }) {
  return run((actor) => setJobDone(actor, jobId, input));
}

export async function saveBriefAction(jobId: string, input: { version: string; values: BriefValues; draft?: StoredDraft }) {
  return run((actor) => saveBrief(actor, jobId, input));
}

/** Story 22.15: saves nothing. */
export async function draftBriefAction(jobId: string, input: { questions: DraftQuestion[] }) {
  return run((actor) => draftBrief(actor, jobId, input), false);
}

export async function askAfterYesAction(id: string, question: string) {
  return run((actor) => askAfterYes(actor, id, question));
}

export async function markSentAction(jobId: string, version: string, sent: boolean) {
  return run((actor) => markSent(actor, jobId, version, sent));
}

export async function askForFactsAction(jobId: string, version: string, link: string) {
  return run((actor) => askForFacts(actor, jobId, version, link));
}

export async function checkFactsAction(jobId: string, version: string, input: { right: boolean; note: string }) {
  return run((actor) => checkFacts(actor, jobId, version, input));
}

export async function addJobAction(requestId: string, kind: JobKind) {
  return run((actor) => addJob(actor, requestId, kind));
}

export async function addPromotionAction(requestId: string, input: PlanInput) {
  return run((actor) => addPromotion(actor, requestId, input));
}

export async function removeJobAction(jobId: string) {
  return run((actor) => removeJob(actor, jobId));
}

export async function addAttachmentsAction(requestId: string, items: AttachmentInput[]) {
  return run((actor) => addAttachments(actor, requestId, items));
}

export async function removeAttachmentAction(id: string) {
  return run((actor) => removeAttachment(actor, id));
}

/** A file picked and then taken out again before anything was sent: nothing on a page changes. */
export async function discardUploadAction(id: string) {
  const actor = actorFromSession(await requireStaffSession());
  await discardUpload(actor, id).catch((error) => console.error("communications request action failed", errorFields(error)));
}
