import { fieldErrors } from "@/data/core/errors";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { applicationIdSchema } from "@/data/hiring/candidates";
import {
  editFeedbackTx,
  feedbackIdSchema,
  feedbackSchema,
  recordFeedbackTx,
  type FeedbackEdit,
  type FeedbackItem,
  type FeedbackRecorded,
} from "@/data/hiring/committee-feedback";
import {
  recordVoteTx,
  voteSchema,
  type ApplicationVotes,
  type VoteItem,
  type VoteRecorded,
} from "@/data/hiring/committee-votes";
import type { VoteBody, VoteOutcome } from "@/data/hiring/vote-model";
import { APPLICATION_NOT_FOUND } from "./candidates";
import { withAccess, type Actor } from "./index";
import { hiringResult, permissionFirst } from "./roles";

/**
 * Committee feedback and votes through the data access layer (E03-REQ-37..53,
 * AD-4, AD-29, story 3.4). Recording and editing feedback needs
 * `committee_feedback.manage`; recording or correcting a vote needs
 * `vote.record` (both hiring manager and admin). Interviewers read both on the
 * profile (`getApplication`); any change they try is refused and recorded.
 * Audit details hold ids, `body`, `outcome` and dates only: never feedback
 * text, sources, notes or correction reasons (AD-4). A refusal by a hiring
 * rule (a future date, a consistory vote first, an ended application) writes
 * nothing and records no event.
 */

export type { ApplicationVotes, FeedbackItem, VoteItem };

export const FEEDBACK_NOT_FOUND = "This feedback isn't available. Reload the page.";

const invalid = <T>(error: Parameters<typeof fieldErrors>[0]) => fail<T>("invalid_input", "Check the highlighted fields.", fieldErrors(error));

/** E03-REQ-37, 39, 40: records feedback on the application. Event `committee_feedback.recorded` on the application, with `feedbackId`. */
export async function recordFeedback(
  actor: Actor | null,
  applicationId: string,
  input: unknown,
  now: Date = new Date(),
): Promise<ActionResult<{ feedbackId: string }>> {
  // Checked before the permission check, so a refusal never records a malformed id.
  if (!applicationIdSchema.safeParse(applicationId).success) return fail("not_found", APPLICATION_NOT_FOUND);
  const refused = await permissionFirst<{ feedbackId: string }>(actor, "committee_feedback.manage", "committee_feedback.recorded", {
    type: "application",
    id: applicationId,
  });
  if (refused) return refused;
  const parsed = feedbackSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  try {
    const recorded = await withAccess<FeedbackRecorded | null>(
      actor,
      {
        permission: "committee_feedback.manage",
        action: "committee_feedback.recorded",
        // On the application, so a refusal inside the transaction still names it.
        record: { type: "application", id: applicationId },
        details: (f) => ({ feedbackId: f.feedbackId, applicationId: f.applicationId, roleId: f.roleId, receivedOn: f.receivedOn }),
      },
      (tx, a) => recordFeedbackTx(tx, applicationId, a.userId, parsed.data, now),
    );
    return recorded ? ok({ feedbackId: recorded.feedbackId }) : fail("not_found", APPLICATION_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}

/**
 * E03-REQ-41: the hiring manager or an admin corrects a feedback entry. Event
 * `committee_feedback.updated`; the same values record nothing.
 */
export async function editFeedback(
  actor: Actor | null,
  feedbackId: string,
  input: unknown,
  now: Date = new Date(),
): Promise<ActionResult<{ changed: boolean }>> {
  // Checked before the permission check, so a refusal never records a malformed id.
  if (!feedbackIdSchema.safeParse(feedbackId).success) return fail("not_found", FEEDBACK_NOT_FOUND);
  const record = { type: "committee_feedback", id: feedbackId };
  const refused = await permissionFirst<{ changed: boolean }>(actor, "committee_feedback.manage", "committee_feedback.updated", record);
  if (refused) return refused;
  const parsed = feedbackSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  try {
    let unchanged = false;
    const edit = await withAccess<FeedbackEdit | null>(
      actor,
      {
        permission: "committee_feedback.manage",
        action: "committee_feedback.updated",
        record,
        details: (f) => ({ applicationId: f.applicationId, roleId: f.roleId, receivedOn: f.receivedOn }),
      },
      async (tx, a) => {
        const result = await editFeedbackTx(tx, feedbackId, a.userId, parsed.data, now);
        if (result && !result.changed) {
          unchanged = true;
          return null;
        }
        return result;
      },
    );
    if (edit) return ok({ changed: true });
    return unchanged ? ok({ changed: false }) : fail("not_found", FEEDBACK_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}

export type VoteSaved = { voteId: string; body: VoteBody; outcome: VoteOutcome; decidedOn: string; corrected: boolean };

/**
 * E03-REQ-42..50: records a committee or consistory vote, or corrects the
 * current one with a reason. Event `vote.recorded` (or `vote.corrected`) on
 * the application with `voteId`, application and role ids, `body`, `outcome` and `decidedOn`.
 * Refusals by an interviewer are recorded as `vote.recorded`.
 */
export async function recordVote(
  actor: Actor | null,
  applicationId: string,
  input: unknown,
  now: Date = new Date(),
): Promise<ActionResult<VoteSaved>> {
  // Checked before the permission check, so a refusal never records a malformed id.
  if (!applicationIdSchema.safeParse(applicationId).success) return fail("not_found", APPLICATION_NOT_FOUND);
  const refused = await permissionFirst<VoteSaved>(actor, "vote.record", "vote.recorded", { type: "application", id: applicationId });
  if (refused) return refused;
  const parsed = voteSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  try {
    const vote = await withAccess<VoteRecorded | null>(
      actor,
      {
        permission: "vote.record",
        action: "vote.recorded",
        allowedAction: (v) => (v.corrected ? "vote.corrected" : "vote.recorded"),
        // On the application, so a refusal inside the transaction still names it.
        record: { type: "application", id: applicationId },
        details: (v) => ({ voteId: v.voteId, applicationId: v.applicationId, roleId: v.roleId, body: v.body, outcome: v.outcome, decidedOn: v.decidedOn }),
      },
      (tx, a) => recordVoteTx(tx, applicationId, a.userId, parsed.data, now),
    );
    if (!vote) return fail("not_found", APPLICATION_NOT_FOUND);
    return ok({ voteId: vote.voteId, body: vote.body, outcome: vote.outcome, decidedOn: vote.decidedOn, corrected: vote.corrected });
  } catch (error) {
    return hiringResult(error);
  }
}
