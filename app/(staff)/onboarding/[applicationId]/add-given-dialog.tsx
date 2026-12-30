"use client";

// Story 26.10: "Add something else" to what we gave a new hire.

import { useState } from "react";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { inputClass, primaryButton, textButton } from "@/components/controls/styles";
import { useSave } from "@/components/forms/use-save";
import { useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { NOTE_MAX } from "@/data/offboarding/possession-kinds";
import { addGivenAction } from "./given-actions";

export function AddGivenDialog({ applicationId, onClose }: { applicationId: string; onClose: () => void }) {
  const [label, setLabel] = useState("");
  const [note, setNote] = useState("");
  const { save, pending, error, fixed } = useSave();
  const mayClose = useUnsavedGuard((label.trim() !== "" || note.trim() !== "") && !pending, "Discard what you typed?");
  const field = (name: "label" | "note", title: string, value: string, set: (v: string) => void) => (
    <label className="flex flex-col gap-1">
      <span className="eyebrow">{title}</span>
      <input
        className={inputClass}
        value={value}
        maxLength={NOTE_MAX}
        disabled={pending}
        aria-invalid={error?.fields[name] ? true : undefined}
        aria-describedby={error?.fields[name] ? `added-${name}-error` : undefined}
        onChange={(e) => (fixed(name), set(e.target.value))}
      />
      <FieldError id={`added-${name}-error`} message={error?.fields[name]} />
    </label>
  );
  return (
    <Dialog open onClose={() => (pending ? undefined : onClose())} title="Add something else">
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!pending) save(() => addGivenAction(applicationId, { label, note }), "Saved", onClose);
        }}
      >
        {field("label", "What it is", label, setLabel)}
        {field("note", "Note (optional)", note, setNote)}
        <p className="m-0 text-sm text-text-muted">Never write a password here.</p>
        {error && Object.keys(error.fields).length === 0 ? <ErrorBox>{error.message}</ErrorBox> : null}
        <div className="flex justify-end gap-2">
          <button type="button" className={textButton} disabled={pending} onClick={() => mayClose() && onClose()}>
            Cancel
          </button>
          <button type="submit" className={primaryButton} disabled={pending}>
            {pending ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
