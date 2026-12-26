"use client";

// The form that renames one stage.

import { useId, useState } from "react";
import { MAX_STAGE_NAME } from "@/data/hiring/setup-text";
import { inputClass, primaryButton, secondaryButton } from "@/components/controls/styles";
import { useUnsavedGuard } from "@/components/unsaved-work/leaving";
import type { StageChanges } from "./use-stage-changes";

export const UNSAVED_NAME = "Discard this unsaved name?";

export function RenameStageForm({ stage, changes, onDone, onCancel }: { stage: { id: string; name: string }; changes: StageChanges; onDone: () => void; onCancel: () => void }) {
  const id = useId();
  const [name, setName] = useState(stage.name);
  useUnsavedGuard(name.trim() !== stage.name && !changes.pending, UNSAVED_NAME);
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim() === stage.name) return onDone();
        changes.rename(stage, name, onDone);
      }}
    >
      <div>
        <label htmlFor={id} className="mb-1 block text-[13px] font-semibold">
          Name
        </label>
        <input id={id} autoFocus onFocus={(e) => e.target.select()} className={inputClass} maxLength={MAX_STAGE_NAME} value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" className={secondaryButton} onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className={primaryButton} disabled={changes.pending || !name.trim()}>
          Save
        </button>
      </div>
    </form>
  );
}
