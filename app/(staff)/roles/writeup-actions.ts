"use server";

// Server actions that save a candidate's writeup or draft it with AI.

import { AI_DRAFT_FAILED, draftWriteup, saveWriteup, type WriteupDraftTexts, type WriteupSaveResult } from "@/data/access/writeups";
import { errorFields } from "@/data/core/log";
import { fail, type ActionResult } from "@/data/core/result";
import { guarded, revalidateHiring } from "../../../data/access/hiring-action-guard";
import { actor } from "@/data/access/staff-actor";

export type WriteupResult = ActionResult<WriteupSaveResult>;

/**
 * E03-REQ-01..05: the Writeup card's Save. Unlike the note actions it keeps
 * the refusal's `details`: on `conflict` they carry the newer writeup.
 */
export async function saveWriteupAction(
  applicationId: string,
  input: { summary: string; strengths: string; concerns: string; questions: string; baseVersion: number; draftedWithAi?: boolean },
): Promise<WriteupResult> {
  const who = await actor();
  const result = await guarded(() => saveWriteup(who, applicationId, input));
  // Also on an unchanged result: a retried save may have committed earlier, so the page reloads the stored version.
  if (result.ok) revalidateHiring();
  return result;
}

export type WriteupDraftResult = ActionResult<WriteupDraftTexts>;

/**
 * E03-REQ-08..13: Draft with AI. Returns the four texts for the editor;
 * nothing is stored or revalidated. Save then carries `draftedWithAi`.
 */
export async function draftWriteupAction(applicationId: string): Promise<WriteupDraftResult> {
  const who = await actor();
  try {
    return await draftWriteup(who, applicationId);
  } catch (error) {
    console.error("writeup draft action failed", errorFields(error));
    return fail("ai_failed", AI_DRAFT_FAILED);
  }
}
