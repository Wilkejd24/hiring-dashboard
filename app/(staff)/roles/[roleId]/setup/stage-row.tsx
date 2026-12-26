/** One stage in the editor's list: its drag handle, name, move and remove buttons and suggested message. */
import type { PointerEvent as ReactPointerEvent } from "react";
import { select as selectClass } from "@/components/controls/styles";
import type { Stage } from "@/data/hiring/setup-definition";
import { inputClass } from "../../ui";
import { iconButton } from "./row-buttons";
import { ArrowDown, ArrowUp, GripVertical, X } from "./row-icons";

export function StageRow({
  stage,
  index: i,
  count,
  editable,
  canDrag,
  dragging,
  pending,
  templates,
  onStartDrag,
  onRename,
  onCommitRename,
  onMove,
  onRemove,
  onSuggest,
}: {
  stage: Stage;
  index: number;
  count: number;
  editable: boolean;
  canDrag: boolean;
  dragging: boolean;
  pending: boolean;
  templates: { id: string; name: string }[];
  onStartDrag: (e: ReactPointerEvent<HTMLSpanElement>, stage: Stage) => void;
  onRename: (name: string) => void;
  onCommitRename: () => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
  /** The stage with its suggested message chosen or cleared. */
  onSuggest: (next: Stage) => void;
}) {
  return (
    <li>
      <div
        className={`flex items-center gap-2 rounded-(--radius) border border-border px-3 py-2 ${
          dragging ? "bg-accent-soft shadow-pop" : "bg-surface"
        }`}
        data-testid="stage-row"
      >
        {canDrag ? (
          <span
            aria-hidden="true"
            data-testid="stage-drag-handle"
            title="Drag to reorder"
            className={`inline-flex w-5 touch-none justify-center text-text-faint select-none hover:text-text-muted ${
              dragging ? "cursor-grabbing" : "cursor-grab"
            }`}
            onPointerDown={(e) => onStartDrag(e, stage)}
          >
            <GripVertical size={18} />
          </span>
        ) : editable ? (
          <span aria-hidden="true" className="w-5" />
        ) : null}
        <span className="w-5 text-xs font-semibold tabular-nums text-text-muted">{i + 1}</span>
        {editable ? (
          <>
            <input
              type="text"
              aria-label={`Stage ${i + 1} name`}
              value={stage.name}
              maxLength={60}
              onChange={(e) => onRename(e.target.value)}
              onBlur={onCommitRename}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  onCommitRename();
                }
              }}
              className={`${inputClass} min-w-0 flex-1`}
            />
            <button type="button" className={iconButton} aria-label={`Move ${stage.name} up`} disabled={i === 0 || pending} onClick={() => onMove(-1)}>
              <ArrowUp />
            </button>
            <button
              type="button"
              className={iconButton}
              aria-label={`Move ${stage.name} down`}
              disabled={i === count - 1 || pending}
              onClick={() => onMove(1)}
            >
              <ArrowDown />
            </button>
            <button
              type="button"
              className={iconButton}
              aria-label={`Remove ${stage.name}`}
              disabled={count === 1 || pending}
              onClick={onRemove}
            >
              <X />
            </button>
          </>
        ) : (
          <span className="flex-1 text-base">{stage.name}</span>
        )}
      </div>
      {editable && templates.length > 0 ? (
        <label className="mt-1 flex flex-wrap items-center gap-2 pl-6 text-sm text-text-muted">
          Suggest after a move here
          <select
            aria-label={`Stage ${i + 1} suggested message`}
            value={stage.suggestedTemplateId && templates.some((t) => t.id === stage.suggestedTemplateId) ? stage.suggestedTemplateId : ""}
            disabled={pending}
            onChange={(e) => {
              const id = e.target.value;
              onSuggest(id ? { ...stage, suggestedTemplateId: id } : { id: stage.id, name: stage.name });
            }}
            className={`${selectClass} w-auto!`}
            data-testid="stage-suggested-template"
          >
            <option value="">No suggested message</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
    </li>
  );
}
