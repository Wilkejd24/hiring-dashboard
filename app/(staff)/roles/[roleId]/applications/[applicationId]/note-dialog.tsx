"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { writeNoteAction, type FormState } from "../../../actions";
import { DialogLeaves } from "../../../../motion";
import { announceSaved, ErrorBox, FieldError, primaryButton, textButton } from "../../../ui";
import { mentionedIds, type Mentionable } from "@/src/hiring/mention-text";
import { MentionTextarea } from "./mention-textarea";

const SAVE_FAILED = "Couldn't save. Check your connection and try again.";

/**
 * E07-REQ-12: the note composer in a dialog, or a bottom sheet below 760px.
 * It saves through the existing note action; the note is never deleted.
 */
export function NoteDialog({ open, onClose, applicationId, people }: { open: boolean; onClose: () => void; applicationId: string; people: Mentionable[] }) {
  // Escape asks first when there is unsaved text, and waits while a save runs.
  const state = useRef({ dirty: false, pending: false });
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      data-testid="note-dialog"
      onCancel={(e) => {
        e.preventDefault();
        if (state.current.pending) return;
        if (state.current.dirty && !window.confirm("Discard your unsaved note?")) return;
        onClose();
      }}
      className="ui-dialog m-auto w-[min(520px,calc(100%-2rem))] rounded-(--radius-lg) bg-surface p-6 text-text shadow-pop backdrop:bg-backdrop max-[759px]:mx-0 max-[759px]:mb-0 max-[759px]:mt-auto max-[759px]:w-full max-[759px]:max-w-full max-[759px]:rounded-b-none max-[759px]:pb-[max(1.5rem,env(safe-area-inset-bottom))]"
    >
      {open ? (
        <>
          <DialogLeaves />
          <h2 id={titleId} className="mb-2">
            Add a note
          </h2>
          <NoteForm applicationId={applicationId} people={people} onClose={onClose} state={state} />
        </>
      ) : null}
    </dialog>
  );
}

function NoteForm({
  applicationId,
  people,
  onClose,
  state,
}: {
  applicationId: string;
  people: Mentionable[];
  onClose: () => void;
  state: { current: { dirty: boolean; pending: boolean } };
}) {
  const [body, setBody] = useState("");
  const [picked] = useState(() => new Set<string>());
  const [error, setError] = useState<{ message: string; field?: string } | null>(null);
  const [pending, startTransition] = useTransition();
  useEffect(() => {
    state.current = { dirty: body.trim() !== "", pending };
  });
  useEffect(() => {
    const ref = state;
    return () => {
      ref.current = { dirty: false, pending: false };
    };
  }, [state]);

  function save() {
    setError(null);
    startTransition(async () => {
      let result: FormState;
      try {
        result = await writeNoteAction(applicationId, body, mentionedIds(body, people, picked));
      } catch {
        setError({ message: SAVE_FAILED });
        return;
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
    if (body.trim() && !window.confirm("Discard your unsaved note?")) return;
    onClose();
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
