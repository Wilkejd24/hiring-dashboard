"use client";

// Story 26.10: ticking a step that gives something asks for the short note.

import { useState } from "react";
import { Dialog } from "@/components/dialogs/dialog";
import { FieldError } from "@/components/forms/form-messages";
import { inputClass } from "@/components/controls/styles";
import { useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { NOTE_MAX } from "@/data/offboarding/possession-kinds";
import { completeOnboardingTaskAction } from "../../roles/onboarding-actions";
import { Actions, FormError, useSubmit } from "../dialog-parts";

export function GiveDialog({ taskId, title, onClose }: { taskId: string; title: string; onClose: () => void }) {
  const [note, setNote] = useState("");
  const { error, pending, run, fields } = useSubmit("Task done", onClose);
  useUnsavedGuard(note.trim() !== "" && !pending, "Discard your unsaved note?");
  return (
    <Dialog open onClose={() => (pending ? undefined : onClose())} title={title} testId="onboarding-give-dialog">
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          run(() => completeOnboardingTaskAction(taskId, { givenNote: note }));
        }}
      >
        <label htmlFor="give-note" className="mb-1 block text-sm font-semibold">
          Note <span className="font-normal text-text-muted">(optional)</span>
        </label>
        <input id="give-note" className={inputClass} value={note} maxLength={NOTE_MAX} disabled={pending} onChange={(e) => setNote(e.target.value)} aria-invalid={fields.givenNote ? true : undefined} aria-describedby="give-note-hint" />
        <p id="give-note-hint" className="mt-1 text-sm text-text-muted">
          For example: 2 keys and a fob. Never write a password here.
        </p>
        <FieldError id="give-note-error" message={fields.givenNote} />
        <FormError error={error} />
        <Actions onClose={onClose} pending={pending} verb="Mark done" />
      </form>
    </Dialog>
  );
}
