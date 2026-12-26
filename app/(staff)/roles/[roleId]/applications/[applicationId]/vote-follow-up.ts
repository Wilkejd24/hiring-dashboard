// Runs the move or hire that was ticked in the vote dialog, after the vote itself is saved.

import { moveAction, type MoveKind } from "../../../move-actions";
import { announceDecision, announceStageMove } from "@/components/candidate/move-announcements";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

type MoveInput = { kind: MoveKind; stageId?: string; reason: string; startDate?: string };
export type FollowPlan = { move: MoveInput; done: string; what: string };

export async function runFollowUp(applicationId: string, plan: FollowPlan | null): Promise<string | null> {
  if (!plan) return null;
  try {
    const result = await moveAction(applicationId, plan.move);
    if (result?.ok) {
      if (plan.move.kind === "hire") announceDecision(applicationId, "hired");
      else if (plan.move.kind === "stage" && plan.move.stageId) announceStageMove(applicationId, plan.move.stageId);
      return null;
    }
    if (!result) return COULD_NOT_SAVE;
    return result.error.message || Object.values(result.error.fields ?? {}).join(" ") || COULD_NOT_SAVE;
  } catch {
    return COULD_NOT_SAVE;
  }
}
