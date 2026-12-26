"use client";

// The confirmation for removing a stage, which asks where its people go.

import { useId, useState } from "react";
import { select as selectClass } from "@/components/controls/styles";
import { primaryButton, secondaryButton } from "../ui";
import type { StageChanges, StageList } from "./use-stage-changes";

/**
 * The remove confirmation. An empty stage needs one click; with people in it,
 * choose where they go (their history shows the move; nothing is sent).
 */
export function RemoveStageForm({
  stage,
  others,
  count,
  archived,
  pending,
  note,
  onConfirm,
  onCancel,
}: {
  stage: { id: string; name: string };
  /** The stages that remain, in order, with where the removed one stood. */
  others: { stages: { id: string; name: string }[]; at: number };
  count: number;
  archived: number;
  pending: boolean;
  note?: string;
  onConfirm: (to: { id: string; name: string } | null) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const fallback = others.stages[Math.max(0, others.at - 1)]?.id ?? "";
  const [chosen, setChosen] = useState(fallback);
  const to = others.stages.find((s) => s.id === chosen) ?? others.stages.find((s) => s.id === fallback) ?? null;
  const people = count === 1 ? "1 person" : `${count} people`;
  return (
    <form
      className="flex flex-col gap-3"
      data-testid="remove-stage"
      onSubmit={(e) => {
        e.preventDefault();
        onConfirm(count > 0 ? to : null);
      }}
    >
      {count > 0 ? (
        <>
          <p className="m-0 text-sm">
            {count === 1 ? "1 person is" : `${count} people are`} in “{stage.name}”
            {archived > 0 ? ` (${archived === count ? (count === 1 ? "archived" : "all archived") : `${archived} of them archived`})` : ""}.
          </p>
          <div>
            <label htmlFor={id} className="mb-1 block text-[13px] font-semibold">
              Move {count === 1 ? "them" : "all of them"} to
            </label>
            <select id={id} autoFocus className={selectClass} value={to?.id ?? ""} onChange={(e) => setChosen(e.target.value)}>
              {others.stages.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <p className="m-0 text-sm text-text-muted">{note ?? "Their history will show the move. No email is sent."}</p>
        </>
      ) : (
        <p className="m-0 text-sm">No one is in “{stage.name}”.</p>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" className={secondaryButton} onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" autoFocus={count === 0} className={primaryButton} disabled={pending || (count > 0 && !to)}>
          {count > 0 ? `Move ${people} and remove` : "Remove stage"}
        </button>
      </div>
    </form>
  );
}

/** `RemoveStageForm` fed from the role's current counts. */
export function Removal({ list, stageId, changes, onDone, onCancel }: { list: StageList; stageId: string; changes: StageChanges; onDone: () => void; onCancel: () => void }) {
  const at = list.stages.findIndex((s) => s.id === stageId);
  if (at < 0) return null;
  const stage = list.stages[at];
  const count = list.open[stageId] ?? 0;
  return (
    <RemoveStageForm
      stage={stage}
      others={{ stages: list.stages.filter((s) => s.id !== stageId), at }}
      count={count}
      archived={list.archived[stageId] ?? 0}
      pending={changes.pending}
      onConfirm={(to) => changes.remove(stage, count, to, onDone)}
      onCancel={onCancel}
    />
  );
}
