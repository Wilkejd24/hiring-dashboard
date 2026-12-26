"use client";

import Link from "@/components/controls/link";
import { useState, useTransition } from "react";
import { link, inputClass, primaryButton, textButton } from "@/components/controls/styles";
import { announceSaved } from "@/components/display/saved-message";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox } from "@/components/forms/form-messages";
import { useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { keepInMindAction, removeFromKeepInMindAction } from "@/app/(staff)/keep-in-mind/actions";

/** Story 16.8: mark a person to keep in mind, change the note, or take them off the list. */

const CONNECTION = "Couldn't reach the dashboard. Check your connection and try again.";

export type KeepProps = {
  applicationId: string;
  personId: string;
  name: string;
  /** Null: not on the list yet. */
  kept: { note: string | null } | null;
};

export function KeepDialog({ open, onClose, ...rest }: KeepProps & { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title={rest.kept ? `${rest.name} is kept in mind` : `Keep ${rest.name} in mind`} testId="keep-dialog">
      <KeepForm {...rest} onClose={onClose} />
    </Dialog>
  );
}

function KeepForm({ applicationId, personId, kept, onClose }: KeepProps & { onClose: () => void }) {
  const [note, setNote] = useState(kept?.note ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  useUnsavedGuard(note.trim() !== (kept?.note ?? "").trim() && !saving, "Discard your unsaved note?");

  function run(call: () => Promise<{ ok: true } | { ok: false; error: { message: string } }>, saved: string) {
    setError(null);
    startSaving(async () => {
      try {
        const result = await call();
        if (!result.ok) return setError(result.error.message);
        announceSaved(saved);
        onClose();
      } catch {
        setError(CONNECTION);
      }
    });
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        run(() => keepInMindAction(applicationId, note), kept ? "Note saved" : "Added to Keep in mind");
      }}
      className="flex flex-col gap-3"
    >
      <label className="flex flex-col gap-1 text-sm font-semibold">
        Note (optional)
        <textarea className={inputClass} rows={3} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      <p className="m-0 text-sm text-text-muted">
        This doesn&apos;t keep their record any longer. It&apos;s deleted on the usual date, shown on the{" "}
        <Link href="/keep-in-mind" className={link} onClick={onClose}>
          Keep in mind list
        </Link>
        .
      </p>
      {error ? <ErrorBox>{error}</ErrorBox> : null}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {kept ? (
          <button type="button" className={`${textButton} mr-auto min-h-11`} disabled={saving} onClick={() => run(() => removeFromKeepInMindAction(personId), "Removed from Keep in mind")}>
            Remove from list
          </button>
        ) : null}
        <button type="button" className={`${textButton} min-h-11`} onClick={onClose}>
          Cancel
        </button>
        <button type="submit" className={`${primaryButton} min-h-11`} disabled={saving}>
          {kept ? "Save note" : "Keep in mind"}
        </button>
      </div>
    </form>
  );
}
