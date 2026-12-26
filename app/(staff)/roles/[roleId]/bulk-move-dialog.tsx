"use client";

// The dialog that moves the selected candidates to a stage.

import { useState } from "react";
import type { Stage } from "@/data/hiring/setup-definition";
import { Dialog } from "@/components/dialogs/dialog";
import { inputClass, primaryButton } from "@/components/controls/styles";
import { useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { bulkMoveAction } from "./bulk-actions";
import { Footer } from "./bulk-footer";
import { Names } from "./bulk-name-list";
import { Results } from "./bulk-results";
import { people, useRun, type DialogProps } from "./use-bulk-run";

export function MoveDialog({ picked, stages, onClose, onDone }: DialogProps & { stages: Stage[] }) {
  const [stageId, setStageId] = useState("");
  const [reason, setReason] = useState("");
  const { progress, outcomes, run } = useRun(onDone);
  useUnsavedGuard((stageId !== "" || reason.trim() !== "") && !progress && !outcomes, "Discard this unsaved move?");
  const stage = stages.find((s) => s.id === stageId);
  return (
    <Dialog open onClose={() => (progress ? undefined : onClose())} title={outcomes ? "Move to stage: done" : `Move ${people(picked.length)}`} testId="bulk-move-dialog">
      {outcomes ? (
        <Results outcomes={outcomes} doneLabel={`Moved to ${stage?.name}`} onClose={onClose} />
      ) : (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!stageId) return;
            void run(picked, async (p) => {
              const result = await bulkMoveAction(p.id, { stageId, reason });
              if (result.ok) return { ok: true };
              const field = result.error.fields?.reason;
              return { ok: false, note: field === "Enter a reason." ? "Moving back needs a reason." : (field ?? result.error.message) };
            });
          }}
        >
          <Names list={picked} />
          <div>
            <label htmlFor="bulk-stage" className="mb-1 block text-sm font-semibold">
              Stage
            </label>
            <select id="bulk-stage" className={inputClass} value={stageId} disabled={progress !== null} onChange={(e) => setStageId(e.target.value)}>
              <option value="">Choose a stage</option>
              {stages.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="bulk-reason" className="mb-1 block text-sm font-semibold">
              Reason or note
            </label>
            <textarea id="bulk-reason" rows={3} maxLength={1000} className={inputClass} value={reason} disabled={progress !== null} onChange={(e) => setReason(e.target.value)} />
            <p className="mt-1 text-sm text-text-muted">Optional going forward (up to 300 characters). Required for anyone who would move back. Saved in each history.</p>
          </div>
          <Footer progress={progress} verb="Moving" onClose={onClose}>
            <button type="submit" className={primaryButton} disabled={progress !== null || stageId === ""}>
              Move {picked.length}
            </button>
          </Footer>
        </form>
      )}
    </Dialog>
  );
}
