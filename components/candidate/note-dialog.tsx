"use client";

import { useRef, useState, useTransition } from "react";
import { writeNoteAction } from "@/app/(staff)/roles/note-actions";
import type { FormState } from "../../data/access/hiring-action-guard";
import { announceSaved } from "@/components/display/saved-message";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { primaryButton, textButton } from "@/components/controls/styles";
import { Dialog } from "@/components/dialogs/dialog";
import { useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { mentionedIds, type Mentionable } from "@/data/hiring/mention-text";
import { MentionTextarea } from "./mention-textarea";

const SAVE_FAILED = "Couldn't save. Check your connection and try again.";

/**
 * E07-REQ-12: the note composer in a dialog, or a bottom sheet below 760px.
 * It saves through the existing note action; the note is never deleted.
 */
export function NoteDialog({ open, onClose, applicationId, people }: { open: boolean; onClose: () => void; applicationId: string; people: Mentionable[] }) {
  // Escape waits while a save runs.
  const savingRef = useRef(false);
  return (
    <Dialog open={open} onClose={() => (savingRef.current ? undefined : onClose())} title="Add a note" testId="note-dialog">
      <NoteForm applicationId={applicationId} people={people} onClose={onClose} savingRef={savingRef} />
    </Dialog>
  );
}

function NoteForm({
  applicationId,
  people,
  onClose,
  savingRef,
}: {
  applicationId: string;
  people: Mentionable[];
  onClose: () => void;
  savingRef: { current: boolean };
}) {
  const [body, setBody] = useState("");
  const [picked] = useState(() => new Set<string>());
  const [error, setError] = useState<{ message: string; field?: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const mayClose = useUnsavedGuard(body.trim() !== "" && !pending, "Discard your unsaved note?");

  function save() {
    setError(null);
    savingRef.current = true;
    startTransition(async () => {
      let result: FormState;
      try {
        result = await writeNoteAction(applicationId, body, mentionedIds(body, people, picked));
      } catch {
        setError({ message: SAVE_FAILED });
        return;
      } finally {
        savingRef.current = false;
      }
      if (result?.ok) {
        announceSaved("Note saved");
        onClose();
      } else if (result) {
        setError({ message: result.error.message, field: result.error.fields?.body });
      }
    });
  }

  const cancel = () => {
    if (mayClose()) onClose();
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (body.trim()) save();
      }}
    >
      <label htmlFor="note-composer" className="sr-only">
        Write a note
      </label>
      <MentionTextarea
        id="note-composer"
        rows={5}
        value={body}
        autoFocus
        onChange={setBody}
        onPick={(id) => picked.add(id)}
        people={people}
        placeholder="Write a note for the team…"
        invalid={Boolean(error?.field)}
        describedBy={error?.field ? "note-composer-error" : undefined}
      />
      <FieldError id="note-composer-error" message={error?.field} />
      {error && !error.field ? (
        <div className="mt-2">
          <ErrorBox>{error.message}</ErrorBox>
        </div>
      ) : null}
      <div className="mt-3 flex justify-end gap-2">
        <button type="button" className={textButton} onClick={cancel} disabled={pending}>
          Cancel
        </button>
        <button type="submit" className={primaryButton} disabled={pending || body.trim() === ""}>
          {pending ? "Save note…" : "Save note"}
        </button>
      </div>
    </form>
  );
}
