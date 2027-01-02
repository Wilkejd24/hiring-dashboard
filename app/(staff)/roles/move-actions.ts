"use server";

// Server actions that move an application on: stage, decline, withdrawal, hire and reopen.

import { declineApplication, moveStage, recordHire, recordWithdrawal, reopenApplication } from "@/data/access/moves";
import { getHirePrep } from "@/data/access/onboarding-reads";
import { fail, type ActionResult } from "@/data/core/result";
import type { HirePrep } from "@/data/hiring/hire-start-date";
import { bare, guarded, revalidateHiring, type FormState } from "../../../data/access/hiring-action-guard";
import { actor } from "@/data/access/staff-actor";

export type MoveKind = "stage" | "decline" | "withdrew" | "hire" | "reopen";

/** E02-REQ-27..31, 48, 54..56, E02-UX-68: every item of the Move menu and Reopen… goes through one reason dialog. */
export async function moveAction(
  applicationId: string,
  input: { kind: MoveKind; stageId?: string; fromStageId?: string; reason: string; startDate?: string; noMessage?: boolean },
): Promise<FormState> {
  const who = await actor();
  const reason = { reason: input.reason };
  const result = await guarded<unknown>(() => {
    switch (input.kind) {
      case "stage":
        return moveStage(who, applicationId, { stageId: input.stageId, fromStageId: input.fromStageId, reason: input.reason });
      case "decline":
        return declineApplication(who, applicationId, { ...reason, noMessage: input.noMessage });
      case "withdrew":
        return recordWithdrawal(who, applicationId, reason);
      case "hire":
        return recordHire(who, applicationId, { reason: input.reason, startDate: input.startDate });
      case "reopen":
        return reopenApplication(who, applicationId, reason);
      default:
        return Promise.resolve(fail("invalid_input", "Choose a move."));
    }
  });
  if (result.ok) revalidateHiring();
  return bare(result);
}

/** E08-REQ-03, 04, 06: what the Hired dialog needs before it opens. */
export async function hirePrepAction(applicationId: string): Promise<ActionResult<HirePrep & { opensOnboarding: boolean }>> {
  const who = await actor();
  return guarded(() => getHirePrep(who, applicationId));
}
