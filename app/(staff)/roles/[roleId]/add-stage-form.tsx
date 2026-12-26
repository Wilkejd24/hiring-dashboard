"use client";

// The form that adds a stage at a chosen place.

import { useId, useState } from "react";
import { select as selectClass, inputClass, primaryButton, secondaryButton } from "@/components/controls/styles";
import { MAX_STAGE_NAME, MAX_STAGES } from "@/data/hiring/setup-text";
import { useUnsavedGuard } from "@/components/unsaved-work/leaving";
import type { StageChanges, StageList } from "./use-stage-changes";

/** Where a new stage can go: at the end, first, or after any stage. */
function PlaceSelect({ id, stages, value, onChange }: { id: string; stages: StageList["stages"]; value: string; onChange: (v: string) => void }) {
  return (
    <select id={id} className={selectClass} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">At the end</option>
      <option value="first">First</option>
      {stages.map((s) => (
        <option key={s.id} value={s.id}>
          After {s.name}
        </option>
      ))}
    </select>
  );
}

export const UNSAVED_STAGE = "Discard this unsaved stage?";

const placeOf = (value: string) => (value === "" ? undefined : value === "first" ? null : value);
const fullMessage = `A role can have at most ${MAX_STAGES} stages.`;

export function AddStageForm({
  list,
  changes,
  afterStageId,
  onDone,
  onCancel,
}: {
  list: StageList;
  changes: StageChanges;
  /** Preselected place; left out, the end. */
  afterStageId?: string;
  onDone?: () => void;
  onCancel?: () => void;
}) {
  const id = useId();
  const [name, setName] = useState("");
  const [place, setPlace] = useState(afterStageId ?? "");
  const full = list.stages.length >= MAX_STAGES;
  useUnsavedGuard(name.trim() !== "" && !changes.pending, UNSAVED_STAGE);
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim() || full) return;
        changes.add(name, placeOf(place), () => {
          setName("");
          onDone?.();
        });
      }}
    >
      <div>
        <label htmlFor={`${id}-name`} className="mb-1 block text-[13px] font-semibold">
          {onCancel ? "Name" : "Add a stage"}
        </label>
        <input id={`${id}-name`} autoFocus={Boolean(onCancel)} className={inputClass} maxLength={MAX_STAGE_NAME} value={name} onChange={(e) => setName(e.target.value)} disabled={full} />
      </div>
      <div>
        <label htmlFor={`${id}-place`} className="mb-1 block text-[13px] font-semibold">
          Where
        </label>
        <PlaceSelect id={`${id}-place`} stages={list.stages} value={list.stages.some((s) => s.id === place) || place === "first" ? place : ""} onChange={setPlace} />
      </div>
      {full ? <p className="m-0 text-sm text-text-muted">{fullMessage}</p> : null}
      <div className="flex justify-end gap-2">
        {onCancel ? (
          <button type="button" className={secondaryButton} onClick={onCancel}>
            Cancel
          </button>
        ) : null}
        <button type="submit" className={onCancel ? primaryButton : secondaryButton} disabled={full || changes.pending || !name.trim()}>
          Add stage
        </button>
      </div>
    </form>
  );
}
