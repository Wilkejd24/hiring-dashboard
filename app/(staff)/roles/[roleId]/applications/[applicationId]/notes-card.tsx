"use client";

import { useState, useTransition } from "react";
import type { NoteItem } from "@/src/access/candidates";
import { formatDay, formatDayTime } from "../../../../format";
import { editNoteAction, writeNoteAction, type FormState } from "../../../actions";
import { announceSaved, ErrorBox, FieldError, inputClass, primaryButton, textButton, useUnsavedGuard } from "../../../ui";

const SAVE_FAILED = "Couldn't save. Check your connection and try again.";
const DISCARD = "Discard your unsaved note?";

/**
 * E02-UX-52..56: the composer, then every note newest first. Edit appears only
 * on the signed-in user's own notes; there is no delete. Leaving with text in
 * the composer or an open edit asks first.
 */
export function NotesCard({
  applicationId,
  currentUserId,
  notes,
  canWrite,
}: {
  applicationId: string;
  currentUserId: string;
  notes: NoteItem[];
  canWrite: boolean;
}) {
  const [body, setBody] = useState("");
  const [error, setError] = useState<{ message: string; field?: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const [editing, setEditing] = useState<string | null>(null);
  useUnsavedGuard(body.trim() !== "" || editing !== null, DISCARD);

  function save() {
    setError(null);
    startTransition(async () => {
      let result: FormState;
      try {
        result = await writeNoteAction(applicationId, body);
      } catch {
        setError({ message: SAVE_FAILED });
        return;
      }
      if (result?.ok) {
        setBody("");
        announceSaved("Note saved");
      } else if (result) {
        setError({ message: result.error.message, field: result.error.fields?.body });
      }
    });
  }

  return (
    <div className="order-1 rounded-lg border border-alabaster bg-white p-5" data-testid="notes-card">
      <h4>Notes on this application</h4>
      {canWrite ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (body.trim()) save();
          }}
        >
          <label htmlFor="note-composer" className="sr-only">
            Write a note
          </label>
          <textarea
            id="note-composer"
            rows={3}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Write a note for the team…"
            aria-invalid={error?.field ? true : undefined}
            aria-describedby={error?.field ? "note-composer-error" : undefined}
            className={inputClass}
          />
          <FieldError id="note-composer-error" message={error?.field} />
          {error && !error.field ? (
            <div className="mt-2">
              <ErrorBox>{error.message}</ErrorBox>
            </div>
          ) : null}
          <div className="mt-2 flex justify-end">
            <button type="submit" className={primaryButton} disabled={pending || body.trim() === ""}>
              {pending ? "Save note…" : "Save note"}
            </button>
          </div>
        </form>
      ) : null}
      {notes.length === 0 ? (
        <p className="mt-3 text-sm text-[#6d6a66]">No notes yet.</p>
      ) : (
        <ul className="mt-2">
          {notes.map((n) => (
            <NoteRow
              key={n.id}
              note={n}
              own={n.authorUserId === currentUserId && canWrite}
              editing={editing === n.id}
              onEdit={() => setEditing(n.id)}
              onDone={() => setEditing(null)}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function NoteRow({
  note,
  own,
  editing,
  onEdit,
  onDone,
}: {
  note: NoteItem;
  own: boolean;
  editing: boolean;
  onEdit: () => void;
  onDone: () => void;
}) {
  const [text, setText] = useState(note.body);
  const [error, setError] = useState<{ message: string; field?: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const fieldId = `note-edit-${note.id}`;

  function save() {
    setError(null);
    startTransition(async () => {
      let result: FormState;
      try {
        result = await editNoteAction(note.id, text);
      } catch {
        setError({ message: SAVE_FAILED });
        return;
      }
      if (result?.ok) {
        onDone();
        announceSaved("Note saved");
      } else if (result) {
        setError({ message: result.error.message, field: result.error.fields?.body });
      }
    });
  }

  return (
    <li className="border-t border-alabaster py-3 first:border-t-0" data-testid="note">
      <div className="flex flex-wrap items-center gap-x-1 text-[13px] font-semibold text-[#6d6a66]">
        <b className="text-charcoal" data-testid="note-author">
          {own ? "You" : note.authorName}
        </b>
        <span>· {formatDayTime(note.createdAt)}</span>
        {note.edited ? <span data-testid="note-edited">· edited {formatDay(note.updatedAt)}</span> : null}
        {own && !editing ? (
          <button
            type="button"
            className="ml-1 px-1 text-[13px] font-semibold text-charcoal underline underline-offset-4"
            onClick={() => {
              setText(note.body);
              setError(null);
              onEdit();
            }}
          >
            Edit
          </button>
        ) : null}
      </div>
      {editing ? (
        <form
          className="mt-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim()) save();
          }}
        >
          <label htmlFor={fieldId} className="sr-only">
            Edit your note
          </label>
          <textarea
            id={fieldId}
            rows={3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-invalid={error?.field ? true : undefined}
            aria-describedby={error?.field ? `${fieldId}-error` : undefined}
            className={inputClass}
          />
          <FieldError id={`${fieldId}-error`} message={error?.field} />
          {error && !error.field ? (
            <div className="mt-2">
              <ErrorBox>{error.message}</ErrorBox>
            </div>
          ) : null}
          <div className="mt-2 flex justify-end gap-2">
            <button type="button" className={textButton} onClick={onDone}>
              Cancel
            </button>
            <button type="submit" className={primaryButton} disabled={pending || text.trim() === ""}>
              {pending ? "Save…" : "Save"}
            </button>
          </div>
        </form>
      ) : (
        <p className="mt-1 whitespace-pre-wrap break-words text-base" data-testid="note-body">
          {note.body}
        </p>
      )}
    </li>
  );
}
