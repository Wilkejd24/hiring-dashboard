"use client";

// The stage board's one dialog at a time: add, rename or remove a stage.

import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox } from "@/components/forms/form-messages";
import { AddStageForm } from "./add-stage-form";
import { Removal } from "./remove-stage-form";
import { RenameStageForm } from "./rename-stage-form";
import type { StageChanges, StageList } from "./use-stage-changes";

export type StageDialog = { kind: "add"; afterStageId?: string } | { kind: "rename" | "remove"; stageId: string };

/** The board's one dialog at a time: add, rename or remove. */
export function StageDialogs({ list, changes, open, onClose }: { list: StageList; changes: StageChanges; open: StageDialog | null; onClose: () => void }) {
  if (!open) return null;
  const stage = open.kind === "add" ? undefined : list.stages.find((s) => s.id === open.stageId);
  if (open.kind !== "add" && !stage) return null;
  const close = () => (changes.clear(), onClose());
  return (
    <Dialog open onClose={close} title={open.kind === "add" ? "Add stage" : `${open.kind === "rename" ? "Rename" : "Remove"} “${stage!.name}”`} testId="stage-dialog">
      {open.kind === "add" ? (
        <AddStageForm list={list} changes={changes} afterStageId={open.afterStageId} onDone={onClose} onCancel={close} />
      ) : open.kind === "rename" ? (
        <RenameStageForm stage={stage!} changes={changes} onDone={onClose} onCancel={close} />
      ) : (
        <Removal list={list} stageId={stage!.id} changes={changes} onDone={onClose} onCancel={close} />
      )}
      {changes.error ? (
        <div className="mt-3">
          <ErrorBox>{changes.error}</ErrorBox>
        </div>
      ) : null}
    </Dialog>
  );
}
