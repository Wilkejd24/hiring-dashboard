// The rules for what a saved committee or consistory vote offers to do next.

import type { ApplicationVotes } from "@/data/access/candidates";
import type { ApplicationOutcome } from "@/data/hiring/model";
import type { VoteBody, VoteOutcome } from "@/data/hiring/vote-model";
import type { Stage } from "@/data/hiring/setup-definition";
import type { OfferedMove } from "@/components/candidate/offered-move-button";

/** E03-REQ-47: the stage a Recommended committee vote offers to move to, when the role has it. */
const CONSISTORY_STAGE = "consistory vote";

export type VoteItem = ApplicationVotes["entries"][number];
export type Saved = { body: VoteBody; outcome: VoteOutcome; decidedOn: string; corrected: boolean; followed?: string };

/**
 * E03-REQ-47: the next step a first vote offers (a correction offers none):
 * Recommended → move to "Consistory vote", only when the current stage comes
 * before it in the application's own stages (never backwards); Approved →
 * Record hire, unless already Hired; Declined → Decline, only with no outcome.
 */
export function offerFor(saved: Saved, outcome: ApplicationOutcome | null, stages: Stage[], currentStageId: string): OfferedMove | null {
  if (saved.corrected) return null;
  if (saved.outcome === "approved") return outcome === null ? { kind: "hire" } : null;
  if (saved.outcome === "declined") return outcome === null ? { kind: "decline" } : null;
  if (outcome !== null) return null;
  const target = stages.findIndex((s) => s.name.trim().toLowerCase() === CONSISTORY_STAGE);
  const current = stages.findIndex((s) => s.id === currentStageId);
  return target >= 0 && current >= 0 && current < target ? { kind: "stage", stage: stages[target] } : null;
}

/** What recording a first vote can finish in the same dialog (E07-REQ-44..46); a correction offers nothing (E07-REQ-49). */
export type FollowUp = { stage: Stage | null; canHire: boolean };

export function voteFollowUp(
  body: VoteBody,
  outcome: ApplicationOutcome | null,
  canMove: boolean,
  stages: Stage[],
  currentStageId: string,
): FollowUp {
  if (!canMove || outcome !== null) return { stage: null, canHire: false };
  const target = stages.findIndex((s) => s.name.trim().toLowerCase() === CONSISTORY_STAGE);
  const current = stages.findIndex((s) => s.id === currentStageId);
  return {
    stage: body === "committee" && target >= 0 && current >= 0 && current < target ? stages[target] : null,
    canHire: body === "consistory",
  };
}
