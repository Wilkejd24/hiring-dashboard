"use client";

import { menuItem, textButton } from "@/components/controls/styles";
import { Dialog } from "@/components/dialogs/dialog";
import { moves, type Candidate, type Move } from "./applications/[applicationId]/move-wording";

/**
 * Story 17.1: "Move to stage" for a board card or a list row: the role's
 * stages, then the ways it ends.
 */

export type StageOption = { id: string; name: string };

/** The move to `to`; a later stage needs no reason. */
export function stageMove(candidate: Candidate, stages: StageOption[], fromStageId: string, to: StageOption): Move {
  const from = stages.findIndex((s) => s.id === fromStageId);
  const forward = from >= 0 && stages.findIndex((s) => s.id === to.id) > from;
  const move = moves(candidate).stage(to as Parameters<ReturnType<typeof moves>["stage"]>[0], forward);
  return { ...move, fromStageId, done: `Moved ${candidate.name} to ${to.name}` };
}

export function MoveToDialog({
  name,
  stages,
  currentStageId,
  onStage,
  onDecline,
  onWithdrew,
  onHire,
  onClose,
}: {
  name: string;
  stages: StageOption[];
  currentStageId: string;
  onStage: (to: StageOption) => void;
  onDecline: () => void;
  onWithdrew: () => void;
  onHire: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog open onClose={onClose} title={`Move ${name}`} testId="move-to-dialog">
      <div className="flex flex-col gap-1">
        {stages.map((s) => (
          <button
            key={s.id}
            type="button"
            className={`${menuItem} disabled:cursor-default disabled:text-text-muted`}
            disabled={s.id === currentStageId}
            onClick={() => onStage(s)}
          >
            {s.name}
            {s.id === currentStageId ? " · current" : ""}
          </button>
        ))}
        <hr className="my-1 border-divider" />
        <button type="button" className={menuItem} onClick={onDecline}>
          Decline…
        </button>
        <button type="button" className={menuItem} onClick={onWithdrew}>
          Withdrew…
        </button>
        <button type="button" className={menuItem} onClick={onHire}>
          Record hire…
        </button>
        <div className="mt-2 flex justify-end">
          <button type="button" className={textButton} onClick={onClose}>
            Cancel
          </button>
        </div>
      </div>
    </Dialog>
  );
}
