"use client";

import { useEffect, useRef, useState, useTransition, type PointerEvent as ReactPointerEvent } from "react";
import Link from "@/app/ui/link";
import { flushSync } from "react-dom";
import { useRouter } from "next/navigation";
import type { RoleStatus } from "@/src/hiring/model";
import type { SetupDefinition, Stage } from "@/src/hiring/setup-definition";
import { MAX_STAGES, moveStage, sameStages } from "@/src/hiring/setup-text";
import { OlderCopyNote, RestoredNote, SaveProblemText, leavingOnPurpose, saveProblem, useKeptChanges, type SaveProblem } from "../../../kept-changes";
import { saveStagesAction } from "../../actions";
import { select as selectClass } from "@/app/ui/styles";
import { Dialog, ErrorBox, inputClass, primaryButton, secondaryButton, textButton } from "../../ui";
import { RemoveStageForm } from "../stage-tools";
import { ArrowDown, ArrowUp, GripVertical, X } from "./row-icons";
import { useStepSaver } from "./setup-steps";

const DISCARD = "Discard your stage changes?";

function newStageName(stages: Stage[]): string {
  const taken = new Set(stages.map((s) => s.name.toLowerCase()));
  for (let i = 1; ; i++) {
    const name = i === 1 ? "New stage" : `New stage ${i}`;
    if (!taken.has(name.toLowerCase())) return name;
  }
}

const iconButton =
  "inline-flex size-9 shrink-0 items-center justify-center rounded-(--radius) border border-border-strong bg-surface text-text enabled:hover:bg-surface-sunken disabled:cursor-not-allowed disabled:opacity-40 max-[759px]:size-11";

/** A drag in progress: the dragged stage, the order at drag start, the order now, and how to stop listening. */
type Drag = { id: string; start: Stage[]; order: Stage[]; stop: () => void };

/**
 * While dragging: the grabbing hand over the whole page (`html.stage-dragging` in
 * globals.css), and no scroll anchoring
 * (on a scrolled page the browser would shift the page as rows swap, and the row
 * would run past the pointer). Returns the undo.
 */
function dragPageStyles(): () => void {
  const html = document.documentElement;
  const before = html.style.overflowAnchor;
  html.classList.add("stage-dragging");
  html.style.overflowAnchor = "none";
  return () => {
    html.classList.remove("stage-dragging");
    html.style.overflowAnchor = before;
  };
}

function sameOrder(a: Stage[], b: Stage[]) {
  return a.length === b.length && a.every((s, i) => s.id === b[i].id);
}

/**
 * E02-UX-09..15: the stage editor. Draft: each add, rename, remove or reorder
 * saves at once. Past Draft: changes wait for Save stages. Interviewers see
 * the list only. Story 17.4: removing a stage with people in it asks where
 * they go; they move when the removal is saved.
 */
export function StageEditor({
  roleId,
  status,
  definition,
  openByStage,
  archivedByStage,
  applicationCount,
  editable,
  templates = [],
  roleSavedAt,
}: {
  roleId: string;
  status: RoleStatus;
  definition: SetupDefinition;
  /** Story 9.6 (E09-REQ-23): the active message templates a stage can suggest after a move. */
  templates?: { id: string; name: string }[];
  openByStage: Record<string, number>;
  /** Of those open applications, how many have an archived candidate (E07-REQ-107). */
  archivedByStage: Record<string, number>;
  applicationCount: number;
  editable: boolean;
  roleSavedAt: number;
}) {
  const draft = status === "draft";
  const [saved, setSaved] = useState<SetupDefinition>(definition);
  const [stages, setStages] = useState<Stage[]>(definition.stages);
  const router = useRouter();
  /** Where the people in each removed stage go when the removal is saved. */
  const [removals, setRemovals] = useState<Record<string, { toStageId: string; expected: number }>>({});
  const [removing, setRemoving] = useState<Stage | null>(null);
  /** The stages the server has, counting a save still on its way. */
  const sent = useRef(definition.stages);
  const [error, setError] = useState<string | SaveProblem | null>(null);
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const list = useRef<HTMLOListElement>(null);
  const drag = useRef<Drag | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const local: SetupDefinition = { ...saved, stages };
  const dirty = !draft && !sameStages(saved, local);
  // REQ-01: the drag handle shows on editable rows when there is something to reorder.
  const canDrag = editable && !pending && stages.length > 1;

  // E02-UX-15: leaving with unsaved stage changes asks first.
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (leavingOnPurpose()) return;
      e.preventDefault();
      e.returnValue = DISCARD;
    };
    const onClick = (e: MouseEvent) => {
      const link = (e.target as Element | null)?.closest?.("a[href]");
      if (!link || e.defaultPrevented) return;
      if (!window.confirm(DISCARD)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty]);

  // Past Draft, held stage changes are kept on this device until saved (a failed save, a reload, an app update).
  // A Draft saves each change at once, so there is nothing held to keep.
  const kept = useKeptChanges<Stage[]>({
    key: editable && !draft ? `role:${roleId}:stages` : null,
    roleSavedAt,
    value: stages,
    dirty,
    restore: (draft, apply) => {
      const usable =
        Array.isArray(draft) &&
        draft.length > 0 &&
        draft.length <= MAX_STAGES &&
        draft.every((s) => s && typeof s.id === "string" && typeof s.name === "string" && (s.suggestedTemplateId === undefined || typeof s.suggestedTemplateId === "string"));
      if (!usable || sameStages(saved, { ...saved, stages: draft })) return false;
      if (apply) setStages(draft);
      return true;
    },
  });

  // A drag still running at unmount stops listening.
  useEffect(() => () => drag.current?.stop(), []);

  /** Saves `next`; resolves true when stored, false when refused or the request failed (the editor shows why). */
  function save(next: Stage[], chosen = removals): Promise<boolean> {
    setError(null);
    // A removed stage with people and nowhere chosen for them (changes restored after a reload): ask.
    const unplaced = saved.stages.find((s) => !next.some((n) => n.id === s.id) && (openByStage[s.id] ?? 0) > 0 && !chosen[s.id]);
    if (unplaced) {
      setRemoving(unplaced);
      return Promise.resolve(false);
    }
    const loaded = sent.current;
    sent.current = next;
    return new Promise<boolean>((resolve) => {
      startTransition(async () => {
        let result: Awaited<ReturnType<typeof saveStagesAction>>;
        try {
          result = await saveStagesAction(roleId, { ...saved, stages: next }, { loaded, removals: chosen });
        } catch (failure) {
          sent.current = loaded;
          // E02-UX-99: never show a failed save as saved. Draft reverts to the
          // saved list; past Draft the edits stay unsaved with the banner (and kept on this device).
          setError(saveProblem(failure));
          if (draft) setStages(saved.stages);
          resolve(false);
          return;
        }
        if (result.ok) {
          // Story 9.6: a suggestion for a template retired meanwhile (in another tab) is dropped by the server; show that.
          const dropped = new Set(result.data.droppedSuggestions);
          const stored = dropped.size ? next.map((s) => (dropped.has(s.id) ? { id: s.id, name: s.name } : s)) : next;
          setSaved({ ...saved, stages: stored });
          setStages(stored);
          sent.current = stored;
          setRemovals({});
          const base = result.data.changed ? "Stages saved." : "No changes to save.";
          const lost = next.filter((s) => dropped.has(s.id)).map((s) => s.name);
          setMessage(lost.length ? `${base} But the suggested message was removed from ${lost.join(", ")}: that template was retired. Choose another.` : base);
          resolve(true);
        } else {
          sent.current = loaded;
          setError(result.error.message);
          // The people in a removed stage changed: forget the choice so Save asks again with the new count.
          if (result.error.code === "stage_count_changed" || result.error.code === "stage_in_use") {
            setRemovals({});
            router.refresh();
          }
          if (draft) setStages(saved.stages);
          resolve(false);
        }
      });
    });
  }

  // E07-REQ-122: Save and continue. Draft saves each change at once, so only a rename still in the field is left; past Draft, the held changes.
  useStepSaver("stages", async () => {
    if (!editable || sameStages(saved, local)) return true;
    return save(stages);
  });

  /** Draft: save now. Past Draft: hold until Save stages. */
  function change(next: Stage[]) {
    setMessage("");
    if (draft) save(next);
    else setStages(next);
  }

  function move(index: number, by: -1 | 1) {
    change(moveStage(stages, index, index + by));
  }

  /**
   * REQ-01: drag a stage by its handle (pointer events: mouse, pen and touch; no
   * library). The row follows the pointer; releasing commits through change(),
   * exactly like ↑/↓. Esc or a cancelled pointer restores the order at drag start.
   * Move, up and cancel are heard on the window: a reordered row can lose pointer capture.
   */
  function startDrag(e: ReactPointerEvent<HTMLSpanElement>, stage: Stage) {
    if (e.button !== 0 || pending || drag.current) return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Capture is a nicety; the window listeners below do the work.
    }
    const pointerId = e.pointerId;

    const onMove = (ev: PointerEvent) => {
      const d = drag.current;
      if (!d || ev.pointerId !== pointerId) return;
      // Measure the row itself, not its <li>: a remove error under a row would make the swap late.
      const rows = Array.from(list.current?.querySelectorAll('[data-testid="stage-row"]') ?? []);
      const from = d.order.findIndex((s) => s.id === d.id);
      // The first row whose vertical midpoint is below the pointer; else the last place.
      const above = rows.findIndex((row) => {
        const r = row.getBoundingClientRect();
        return ev.clientY < r.top + r.height / 2;
      });
      const to = above === -1 ? d.order.length - 1 : above > from ? above - 1 : above;
      if (to === from) return;
      const next = moveStage(d.order, from, to);
      d.order = next;
      // Render now, so the next move measures the rows in their new places.
      flushSync(() => setStages(next));
    };
    const onUp = (ev: PointerEvent) => {
      const d = drag.current;
      if (!d || ev.pointerId !== pointerId) return;
      d.stop();
      if (!sameOrder(d.start, d.order)) change(d.order);
    };
    const cancel = () => {
      const d = drag.current;
      if (!d) return;
      d.stop();
      setStages(d.start);
    };
    const onCancel = (ev: PointerEvent) => {
      if (ev.pointerId === pointerId) cancel();
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape") return;
      ev.preventDefault();
      cancel();
    };
    const restorePage = dragPageStyles();
    const stop = () => {
      restorePage();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey);
      drag.current = null;
      setDraggingId(null);
    };

    drag.current = { id: stage.id, start: stages, order: stages, stop };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey);
    setDraggingId(stage.id);
  }

  /** The people who would be in this stage after the removals already chosen. */
  const peopleIn = (stageId: string) =>
    (openByStage[stageId] ?? 0) + Object.entries(removals).reduce((n, [from, r]) => (r.toStageId === stageId ? n + (openByStage[from] ?? 0) : n), 0);

  function remove(stage: Stage) {
    if (peopleIn(stage.id) > 0) return setRemoving(stage);
    change(stages.filter((s) => s.id !== stage.id));
  }

  function confirmRemoval(stage: Stage, to: { id: string }) {
    // Anyone already bound for this stage goes on to the new one.
    const next = Object.fromEntries(Object.entries(removals).map(([from, r]) => [from, r.toStageId === stage.id ? { ...r, toStageId: to.id } : r]));
    if ((openByStage[stage.id] ?? 0) > 0) next[stage.id] = { toStageId: to.id, expected: openByStage[stage.id] };
    setRemovals(next);
    setRemoving(null);
    setMessage("");
    setStages(stages.filter((s) => s.id !== stage.id));
  }

  function add() {
    const next = [...stages, { id: crypto.randomUUID(), name: newStageName(stages) }];
    change(next);
    requestAnimationFrame(() => {
      const inputs = list.current?.querySelectorAll<HTMLInputElement>("input");
      inputs?.[inputs.length - 1]?.select();
    });
  }

  function rename(id: string, name: string) {
    setStages((all) => all.map((s) => (s.id === id ? { ...s, name } : s)));
  }

  /** Draft: a rename saves when the name field loses focus or on Enter. */
  function commitRename() {
    if (draft && !sameStages(saved, local)) save(stages);
  }

  return (
    <div data-testid="stage-editor">
      {kept.restored ? (
        <RestoredNote
          onDiscard={() => {
            kept.discard();
            setStages(saved.stages);
            setRemovals({});
            setError(null);
          }}
        />
      ) : null}
      <OlderCopyNote kept={kept} />
      <p className="mt-1 text-sm text-text-muted">Hired, Declined and Withdrew are outcomes, not stages.</p>

      <ol ref={list} className="mt-3 flex flex-col gap-1.5" aria-label="Stages in order">
        {stages.map((stage, i) => (
          <li key={stage.id}>
            <div
              className={`flex items-center gap-2 rounded-(--radius) border border-border px-3 py-2 ${
                draggingId === stage.id ? "bg-accent-soft shadow-pop" : "bg-surface"
              }`}
              data-testid="stage-row"
            >
              {canDrag ? (
                <span
                  aria-hidden="true"
                  data-testid="stage-drag-handle"
                  title="Drag to reorder"
                  className={`inline-flex w-5 touch-none justify-center text-text-faint select-none hover:text-text-muted ${
                    draggingId === stage.id ? "cursor-grabbing" : "cursor-grab"
                  }`}
                  onPointerDown={(e) => startDrag(e, stage)}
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
                    onChange={(e) => rename(stage.id, e.target.value)}
                    onBlur={commitRename}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        commitRename();
                      }
                    }}
                    className={`${inputClass} min-w-0 flex-1`}
                  />
                  <button type="button" className={iconButton} aria-label={`Move ${stage.name} up`} disabled={i === 0 || pending} onClick={() => move(i, -1)}>
                    <ArrowUp />
                  </button>
                  <button
                    type="button"
                    className={iconButton}
                    aria-label={`Move ${stage.name} down`}
                    disabled={i === stages.length - 1 || pending}
                    onClick={() => move(i, 1)}
                  >
                    <ArrowDown />
                  </button>
                  <button
                    type="button"
                    className={iconButton}
                    aria-label={`Remove ${stage.name}`}
                    disabled={stages.length === 1 || pending}
                    onClick={() => remove(stage)}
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
                    change(stages.map((s) => (s.id === stage.id ? (id ? { ...s, suggestedTemplateId: id } : { id: s.id, name: s.name }) : s)));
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
        ))}
      </ol>

      {editable ? (
        <button type="button" className={`${secondaryButton} mt-2`} disabled={stages.length >= MAX_STAGES || pending} onClick={add}>
          + Add stage
        </button>
      ) : null}

      {error ? (
        <div className="mt-3">
          <ErrorBox>{typeof error === "string" ? error : <SaveProblemText problem={error} />}</ErrorBox>
        </div>
      ) : null}

      {dirty ? (
        <>
          <div
            className="mt-4 rounded-(--radius) border border-warning-text/25 border-l-4 border-l-warning-text bg-warning-bg px-3 py-2.5 text-sm text-text"
            data-testid="unsaved-banner"
          >
            You have unsaved stage changes.
            {applicationCount > 0 ? " Once saved, they apply to everyone in this role." : ""}
            {Object.keys(removals).length > 0 ? " People in a removed stage move when you save." : ""}
          </div>
          <div className="mt-2.5 flex gap-2">
            <button type="button" className={primaryButton} disabled={pending} onClick={() => save(stages)}>
              {pending ? "Save stages…" : "Save stages"}
            </button>
            <button
              type="button"
              className={textButton}
              disabled={pending}
              onClick={() => {
                kept.discard();
                setStages(saved.stages);
                setRemovals({});
                setError(null);
              }}
            >
              Discard changes
            </button>
          </div>
        </>
      ) : null}
      {editable && draft ? (
        <p className="mt-3 text-sm text-text-muted">While the role is a Draft, each change saves right away.</p>
      ) : null}
      <p role="status" aria-live="polite" className="mt-2 text-sm">
        {message}
      </p>
      {removing ? (
        <Dialog open onClose={() => setRemoving(null)} title={`Remove “${removing.name}”`} testId="stage-dialog">
          <RemoveStageForm
            stage={removing}
            others={{
              stages: stages.filter((s) => s.id !== removing.id),
              // Where it stood: its place now, or in the saved list once it is already gone.
              at: Math.max(0, (stages.some((s) => s.id === removing.id) ? stages : saved.stages).findIndex((s) => s.id === removing.id)),
            }}
            count={peopleIn(removing.id)}
            archived={archivedByStage[removing.id] ?? 0}
            pending={pending}
            note="They move when you save. Their history will show the move. No email is sent."
            onConfirm={(to) => confirmRemoval(removing, to!)}
            onCancel={() => setRemoving(null)}
          />
        </Dialog>
      ) : null}
    </div>
  );
}
