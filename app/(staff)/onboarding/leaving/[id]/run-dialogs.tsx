"use client";

// The small dialogs that change an offboarding's head: the last day, who runs it, who gets their email, and staying.

import { useState } from "react";
import { inputClass, primaryButton, textButton } from "@/components/controls/styles";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox } from "@/components/forms/form-messages";
import { useChanged, useUnsavedGuard } from "@/components/unsaved-work/leaving";
import type { OffboardingPage } from "@/data/access/offboarding";
import { firstNameOf } from "@/data/core/first-name";
import { emailToAction, endAction, lastDayAction, runnerAction } from "./actions";
import { useRunAct } from "./use-run-act";

export type RunDialog = "lastDay" | "runner" | "emailTo" | "staying";

export function RunDialogs({ open, view, onClose }: { open: RunDialog | null; view: OffboardingPage; onClose: () => void }) {
  if (!open) return null;
  return <OneDialog kind={open} view={view} onClose={onClose} />;
}

function OneDialog({ kind, view, onClose }: { kind: RunDialog; view: OffboardingPage; onClose: () => void }) {
  const { act, pending, error } = useRunAct();
  const [value, setValue] = useState(kind === "lastDay" ? view.run.lastDay : kind === "runner" ? view.run.runnerId : (view.run.emailToId ?? ""));
  const mayClose = useUnsavedGuard(useChanged(value) && !pending, "Discard your change?");
  const id = view.run.id;
  const first = firstNameOf(view.person.name);
  const titles = { lastDay: "Change the last day", runner: "Change who runs it", emailTo: `Who gets ${first}’s new email`, staying: `${first} is staying?` };
  const save = () => {
    if (kind === "lastDay") act(() => lastDayAction(id, value), "Last day changed", onClose);
    else if (kind === "runner") act(() => runnerAction(id, value), "Saved", onClose);
    else if (kind === "emailTo") act(() => emailToAction(id, value || null), "Saved", onClose);
    else act(() => endAction(id), "Offboarding ended", onClose);
  };
  return (
    <Dialog open onClose={() => !pending && onClose()} title={titles[kind]} testId="run-dialog">
      <form
        className="flex flex-col gap-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (!pending) save();
        }}
      >
        {kind === "lastDay" ? (
          <label className="eyebrow flex flex-col gap-1">
            Last day
            <input type="date" className={inputClass} value={value} min={view.today} onChange={(e) => setValue(e.target.value)} />
          </label>
        ) : kind === "staying" ? (
          <p className="m-0 text-sm">This ends the offboarding and keeps it under Finished. No reason is asked.</p>
        ) : (
          <label className="eyebrow flex flex-col gap-1">
            Staff member
            <select className={inputClass} value={value} onChange={(e) => setValue(e.target.value)}>
              {kind === "emailTo" ? <option value="">Not chosen yet</option> : null}
              {view.staff.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {error ? <ErrorBox>{error}</ErrorBox> : null}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={textButton} disabled={pending} onClick={() => mayClose() && onClose()}>
            Cancel
          </button>
          <button type="submit" className={primaryButton} disabled={pending}>
            {pending ? "Saving…" : kind === "staying" ? `End it, ${first} is staying` : "Save"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
