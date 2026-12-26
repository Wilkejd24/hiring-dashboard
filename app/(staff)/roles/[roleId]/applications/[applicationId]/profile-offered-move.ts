// The move a recorded vote offers in the "Needs you" line, and the reason it fills in.

import type { ApplicationProfile } from "@/data/access/candidates";
import { OFFERED_STAGE_NAME } from "@/data/hiring/needs-you";
import { formatChurchDate } from "@/components/formatting/format";
import type { OfferedMove } from "@/components/candidate/offered-move-button";

export function offeredMove(app: ApplicationProfile, moves: boolean, stageIndex: number) {
  // E07-REQ-115 / 32: the move a waiting vote offers, opened in the same reason dialog as Move ▾.
  const offeredStage = app.roleStages.find((st) => st.name.trim().toLowerCase() === OFFERED_STAGE_NAME && stageIndex >= 0 && app.roleStages.indexOf(st) > stageIndex);
  const offer: OfferedMove | null =
    !moves || app.outcome
      ? null
      : app.votes.consistory?.outcome === "approved"
        ? { kind: "hire" }
        : app.votes.committee?.outcome === "recommended" && !app.votes.consistory && offeredStage
          ? { kind: "stage", stage: offeredStage }
          : null;
  const offerReason =
    offer?.kind === "hire" && app.votes.consistory
      ? `Consistory vote: Approved (${formatChurchDate(app.votes.consistory.decidedOn)}).`
      : app.votes.committee
        ? `Committee vote: Recommended (${formatChurchDate(app.votes.committee.decidedOn)}).`
        : "";

  return { offer, offerReason };
}
