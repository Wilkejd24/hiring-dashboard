"use client";

// The "Edit stages" dialog, which adds, renames, reorders and removes a role's stages in one place.

import { useEffect, useRef, useState } from "react";
import { iconButton, inputClass, textButton } from "@/components/controls/styles";
import { MAX_STAGE_NAME } from "@/data/hiring/setup-text";
import { mayDiscard, useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox } from "@/components/forms/form-messages";
import { AddStageForm, UNSAVED_STAGE } from "./add-stage-form";
import { Removal } from "./remove-stage-form";
import { UNSAVED_NAME } from "./rename-stage-form";
import { StageNotice } from "./stage-notice";
import { useStageChanges, type StageList } from "./use-stage-changes";

const square = `${iconButton()} shrink-0`;

/** "Edit stages": add, rename, reorder and remove in one dialog. */
export function EditStagesDialog({ list, onClose }: { list: StageList; onClose: () => void }) {
  const changes = useStageChanges(list.roleId);
  const [removing, setRemoving] = useState<string | null>(null);
  const rows = useRef<HTMLOListElement>(null);
  const refocus = useRef<string | null>(null);
  // A name saves when its box is left; until then it is only typed.
  const [renaming, setRenaming] = useState(false);
  useUnsavedGuard(renaming, UNSAVED_NAME);
  const target = list.stages.find((s) => s.id === removing);

  // A reordered row keeps the focus on its arrow (or the other one, at an end).
  useEffect(() => {
    if (!refocus.current || changes.pending) return;
    const [id, by] = refocus.current.split(":");
    refocus.current = null;
    const find = (d: string) => rows.current?.querySelector<HTMLButtonElement>(`[data-move="${id}:${d}"]:not(:disabled)`);
    (find(by) ?? find(by === "1" ? "-1" : "1"))?.focus();
  });

  return (
    <Dialog open onClose={onClose} title={target ? `Remove “${target.name}”` : "Edit stages"} testId="edit-stages">
      {target ? (
        <Removal list={list} stageId={target.id} changes={changes} onDone={() => setRemoving(null)} onCancel={() => (changes.clear(), setRemoving(null))} />
      ) : (
        <div className="flex max-h-[70vh] flex-col gap-4 overflow-y-auto p-0.5">
          <ol ref={rows} className="m-0 flex list-none flex-col gap-2 p-0" aria-label="Stages in order">
            {list.stages.map((stage, i) => {
              const commit = (input: HTMLInputElement) => {
                const name = input.value.trim();
                if (!name) input.value = stage.name;
                else if (name !== stage.name && !changes.pending) changes.rename(stage, name);
              };
              const move = (by: -1 | 1) => {
                refocus.current = `${stage.id}:${by}`;
                changes.move(stage, by);
              };
              return (
                <li key={stage.id} className="flex items-center gap-1.5" data-testid="edit-stage-row">
                  <input
                    key={stage.name}
                    aria-label={`Stage ${i + 1} name`}
                    defaultValue={stage.name}
                    maxLength={MAX_STAGE_NAME}
                    className={`${inputClass} min-w-0 flex-1`}
                    onChange={(e) => setRenaming(e.target.value.trim() !== stage.name)}
                    onBlur={(e) => {
                      setRenaming(false);
                      commit(e.currentTarget);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        setRenaming(false);
                        commit(e.currentTarget);
                      }
                    }}
                  />
                  <button type="button" className={square} data-move={`${stage.id}:-1`} aria-label={`Move ${stage.name} up`} disabled={i === 0 || changes.pending} onClick={() => move(-1)}>
                    <span aria-hidden="true">↑</span>
                  </button>
                  <button type="button" className={square} data-move={`${stage.id}:1`} aria-label={`Move ${stage.name} down`} disabled={i === list.stages.length - 1 || changes.pending} onClick={() => move(1)}>
                    <span aria-hidden="true">↓</span>
                  </button>
                  <button type="button" className={square} aria-label={`Remove ${stage.name}`} disabled={list.stages.length === 1 || changes.pending} onClick={() => (changes.clear(), setRemoving(stage.id))}>
                    <span aria-hidden="true">✕</span>
                  </button>
                </li>
              );
            })}
          </ol>
          <AddStageForm list={list} changes={changes} />
        </div>
      )}
      {changes.error ? (
        <div className="mt-3">
          <ErrorBox>{changes.error}</ErrorBox>
        </div>
      ) : null}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <StageNotice changes={changes} />
        {target ? null : (
          <button type="button" className={`${textButton} ml-auto min-h-11`} onClick={() => mayDiscard(UNSAVED_STAGE) && onClose()}>
            Done
          </button>
        )}
      </div>
    </Dialog>
  );
}
