"use server";

// Server actions that record committee feedback and votes.

import { editFeedback, recordFeedback, recordVote, type VoteSaved } from "@/data/access/committee";
import type { ActionResult } from "@/data/core/result";
import { bare, guarded, revalidateHiring, type FormState } from "../../../data/access/hiring-action-guard";
import { actor } from "@/data/access/staff-actor";

export type FeedbackForm = { receivedOn: string; source: string; body: string };

/** E03-REQ-37, 39, 40: the Committee card's Add feedback. */
export async function recordFeedbackAction(applicationId: string, input: FeedbackForm): Promise<FormState> {
  const who = await actor();
  const result = await guarded(() => recordFeedback(who, applicationId, input));
  if (result.ok) revalidateHiring();
  return bare(result);
}

/** E03-REQ-41: Save on an edited feedback entry. */
export async function editFeedbackAction(feedbackId: string, input: FeedbackForm): Promise<FormState> {
  const who = await actor();
  const result = await guarded(() => editFeedback(who, feedbackId, input));
  if (result.ok) revalidateHiring();
  return bare(result);
}

export type VoteResult = ActionResult<VoteSaved>;

/** E03-REQ-42..50: Record or Correct a committee or consistory vote. The page then offers the next step (E03-REQ-47). */
export async function recordVoteAction(
  applicationId: string,
  input: { body: string; outcome: string; decidedOn: string; note: string; correctionReason: string },
): Promise<VoteResult> {
  const who = await actor();
  const result = await guarded(() => recordVote(who, applicationId, input));
  if (result.ok) revalidateHiring();
  return result;
}
