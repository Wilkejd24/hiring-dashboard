// How the move and hire dialogs tell the profile what just happened, so it can offer a message.

import type { DecidedOutcome } from "@/data/comms/model";

export const DECISION_EVENT = "hiring:decision-recorded";
export type DecisionAnnounced = { applicationId: string; outcome: DecidedOutcome };

/**
 * E05-REQ-38: tells the Messages card that this application was just declined
 * or hired (the Move menu is gone once the page shows the outcome, so the card
 * offers the decision message).
 */
export function announceDecision(applicationId: string, outcome: DecidedOutcome) {
  window.dispatchEvent(new CustomEvent<DecisionAnnounced>(DECISION_EVENT, { detail: { applicationId, outcome } }));
}

export const STAGE_MOVE_EVENT = "hiring:stage-moved";
export type StageMoveAnnounced = { applicationId: string; stageId: string };

/**
 * Story 9.6 (E09-REQ-24): tells the profile that this application was just moved to a stage, so it can offer that
 * stage's suggested message. Only an offer: nothing is sent because of a move (E09-REQ-25).
 */
export function announceStageMove(applicationId: string, stageId: string) {
  window.dispatchEvent(new CustomEvent<StageMoveAnnounced>(STAGE_MOVE_EVENT, { detail: { applicationId, stageId } }));
}
