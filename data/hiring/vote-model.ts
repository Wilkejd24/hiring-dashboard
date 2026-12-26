// The words and limits of committee feedback and of the committee and consistory votes.

/** E03-REQ-39: committee feedback limits (also checks on `committee_feedback`). */
export const FEEDBACK_SOURCE_MAX = 120;
export const FEEDBACK_BODY_MAX = 5_000;

/** E03-REQ-42, 43 (AD-29): who voted. */
export const voteBodies = ["committee", "consistory"] as const;
export type VoteBody = (typeof voteBodies)[number];

/** E03-REQ-42, 43: committee ⇒ recommended or declined; consistory ⇒ approved or declined (a check on `application_vote`). */
export const voteOutcomes = ["recommended", "approved", "declined"] as const;
export type VoteOutcome = (typeof voteOutcomes)[number];

export const VOTE_OUTCOMES_BY_BODY: Readonly<Record<VoteBody, readonly VoteOutcome[]>> = {
  committee: ["recommended", "declined"],
  consistory: ["approved", "declined"],
};

/** E03-REQ-50: the longest vote note; E03-REQ-45: the longest correction reason. */
export const VOTE_NOTE_MAX = 2_000;
export const VOTE_CORRECTION_REASON_MAX = 500;

const VOTE_BODY_LABELS: Record<VoteBody, string> = { committee: "Committee", consistory: "Consistory" };
export function voteBodyLabel(body: VoteBody): string {
  return VOTE_BODY_LABELS[body];
}

const VOTE_OUTCOME_LABELS: Record<VoteOutcome, string> = { recommended: "Recommended", approved: "Approved", declined: "Declined" };
export function voteOutcomeLabel(outcome: VoteOutcome): string {
  return VOTE_OUTCOME_LABELS[outcome];
}

/** E03-REQ-48: an application's current vote per body (null when none). */
export type CurrentVote = { outcome: VoteOutcome; decidedOn: string };
export type CurrentVotes = Record<VoteBody, CurrentVote | null>;
