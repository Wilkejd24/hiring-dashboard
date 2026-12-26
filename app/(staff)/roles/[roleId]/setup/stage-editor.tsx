"use client";

import { useRef, useState, useTransition } from "react";
import Link from "@/components/controls/link";
import { useRouter } from "next/navigation";
import type { RoleStatus } from "@/data/hiring/model";
import type { SetupDefinition, Stage } from "@/data/hiring/setup-definition";
import { MAX_STAGES, moveStage, sameStages } from "@/data/hiring/setup-text";
import { OlderCopyNote, RestoredNote, useKeptChanges } from "@/components/unsaved-work/kept-changes";
import { SaveProblemText, saveProblem, type SaveProblem } from "@/components/unsaved-work/save-problem";
import { saveStagesAction } from "../../stage-actions";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox } from "@/components/forms/form-messages";
import { secondaryButton } from "@/components/controls/styles";
import { useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { RemoveStageForm } from "../remove-stage-form";
import { useStepSaver } from "./setup-steps";
import { StageRow } from "./stage-row";
import { StageUnsavedChanges } from "./stage-unsaved-changes";
import { useStageDrag } from "./use-stage-drag";

const DISCARD = "Discard your stage changes?";

function newStageName(stages: Stage[]): string {
  const taken = new Set(stages.map((s) => s.name.toLowerCase()));
  for (let i = 1; ; i++) {
    const name = i === 1 ? "New stage" : `New stage ${i}`;
    if (!taken.has(name.toLowerCase())) return name;
  }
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
  const local: SetupDefinition = { ...saved, stages };
  const dirty = !draft && !sameStages(saved, local);
  // REQ-01: the drag handle shows on editable rows when there is something to reorder.
  const canDrag = editable && !pending && stages.length > 1;

  // E02-UX-15: leaving with unsaved stage changes asks first.
  useUnsavedGuard(dirty, DISCARD);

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

  const { draggingId, startDrag } = useStageDrag({ list, stages, setStages, pending, change });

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
          <StageRow
            key={stage.id}
            stage={stage}
            index={i}
            count={stages.length}
            editable={editable}
            canDrag={canDrag}
            dragging={draggingId === stage.id}
            pending={pending}
            templates={templates}
            onStartDrag={startDrag}
            onRename={(name) => rename(stage.id, name)}
            onCommitRename={commitRename}
            onMove={(by) => move(i, by)}
            onRemove={() => remove(stage)}
            onSuggest={(next) => change(stages.map((s) => (s.id === stage.id ? next : s)))}
          />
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
        <StageUnsavedChanges
          applicationCount={applicationCount}
          movesPeople={Object.keys(removals).length > 0}
          pending={pending}
          onSave={() => save(stages)}
          onDiscard={() => {
            kept.discard();
            setStages(saved.stages);
            setRemovals({});
            setError(null);
          }}
        />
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
