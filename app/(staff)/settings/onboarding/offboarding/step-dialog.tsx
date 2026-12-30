"use client";

// Add step, Edit and Remove on the offboarding list.

import { useState, useTransition } from "react";
import { textButton } from "@/components/controls/styles";
import { CONNECTION } from "@/components/forms/connection-error";
import { ErrorBox } from "@/components/forms/form-messages";
import { announceSaved } from "@/components/display/saved-message";
import { StepDialog, type Staff, type StepForm } from "@/components/onboarding/step-dialog";
import type { StepPart } from "@/data/offboarding/step-kinds";
import { addStepAction, removeStepAction, updateStepAction } from "./actions";

export function AddStepButton({ part, title, staff }: { part: StepPart; title: string; staff: Staff }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={textButton} aria-label={`Add a step to ${title}`} onClick={() => setOpen(true)}>
        Add a step
      </button>
      {open ? <StepDialog staff={staff} onSave={(form) => addStepAction(part, form)} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

export function EditStepButton({ id, values, staff }: { id: string; values: StepForm; staff: Staff }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={textButton} aria-label={`Edit step ${values.title}`} onClick={() => setOpen(true)}>
        Edit
      </button>
      {open ? <StepDialog staff={staff} values={values} onSave={(form) => updateStepAction(id, form)} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

export function RemoveStepButton({ id, title }: { id: string; title: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function remove() {
    if (!window.confirm(`Remove "${title}" from the list? An offboarding already started keeps it.`)) return;
    setError(null);
    startTransition(async () => {
      const result = await removeStepAction(id).catch(() => null);
      if (result?.ok) return announceSaved("Step removed");
      setError(result?.error.message ?? CONNECTION);
    });
  }

  return (
    <>
      <button type="button" className={textButton} disabled={pending} onClick={remove} aria-label={`Remove step ${title}`}>
        {pending ? "Removing…" : "Remove"}
      </button>
      {error ? (
        <div className="basis-full">
          <ErrorBox>{error}</ErrorBox>
        </div>
      ) : null}
    </>
  );
}
