"use client";

import { menuItem } from "@/app/ui/styles";
import { Dialog, textButton } from "../ui";
import { moves, type Candidate, type Move } from "./applications/[applicationId]/move-menu";

/**
 * Story 17.1: "Move to stage" for a board card or a list row: the stages of
 * the application's own setup version, then the ways it ends.
 */

export type StageOption = { id: string; name: string };

/** The move to `to`; a later stage of the application's own version needs no reason. */
export function stageMove(candidate: Candidate, own: StageOption[], fromStageId: string, to: StageOption): Move {
  const from = own.findIndex((s) => s.id === fromStageId);
  const forward = from >= 0 && own.findIndex((s) => s.id === to.id) > from;
  const move = moves(candidate).stage(to as Parameters<ReturnType<typeof moves>["stage"]>[0], forward);
  return { ...move, fromStageId, done: `Moved ${candidate.name} to ${to.name}` };
}

export function MoveToDialog({
  name,
  stages,
  currentStageId,
  setupVersion,
  currentVersion,
  onStage,
  onDecline,
  onWithdrew,
  onHire,
  onClose,
}: {
  name: string;
  stages: StageOption[];
  currentStageId: string;
  setupVersion: number;
  currentVersion: number;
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
        {setupVersion < currentVersion ? (
          <p className="m-0 px-3 pt-1.5 text-xs font-semibold text-text-muted">On setup version {setupVersion}. Stages added later aren&apos;t available.</p>
        ) : null}
        <div className="mt-2 flex justify-end">
          <button type="button" className={textButton} onClick={onClose}>
            Cancel
          </button>
        </div>
      </div>
    </Dialog>
  );
}
