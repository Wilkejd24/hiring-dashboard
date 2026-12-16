"use client";

import { EmptyState } from "@/app/ui/empty-state";
import { NotebookPen } from "@/app/ui/icons";
import { Card } from "@/app/ui/card";
import Link from "next/link";
import { useState, useTransition } from "react";
import type { NoteItem } from "@/src/access/candidates";
import { formatDay, formatDayTime } from "../../../../format";
import { editNoteAction, type FormState } from "../../../actions";
import { announceSaved, ErrorBox, FieldError, inputClass, primaryButton, secondaryButton, textButton, useUnsavedGuard } from "../../../ui";
import { openProfileDialog } from "./profile-dialogs";

const SAVE_FAILED = "Couldn't save. Check your connection and try again.";
const DISCARD = "Discard your unsaved note?";

/**
 * E02-UX-52..56 (story 8: the composer moved to the header's Note dialog): every note newest first. Edit appears only
 * on the signed-in user's own notes; there is no delete. Leaving with an open edit asks first.
 */
export function NotesCard({
  currentUserId,
  notes,
  canWrite,
  limit,
  allHref,
}: {
  currentUserId: string;
  notes: NoteItem[];
  canWrite: boolean;
  /** E07-REQ-22: the Overview shows the latest few; the rest are on the Activity tab. */
  limit?: number;
  allHref?: string;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  useUnsavedGuard(editing !== null, DISCARD);

  return (
    <Card
      title="Notes on this application"
      data-testid="notes-card"
      actions={
        canWrite ? (
          <button type="button" className={secondaryButton} onClick={() => openProfileDialog("note")} data-testid="add-note">
            Add note
          </button>
        ) : null
      }
    >
      {notes.length === 0 ? (
        <EmptyState icon={<NotebookPen size={20} />} title="No notes yet." />
      ) : (
        <ul className="mt-2">
          {(limit ? notes.slice(0, limit) : notes).map((n) => (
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
      {limit && allHref && notes.length > limit ? (
        <p className="mt-2 text-sm">
          <Link href={allHref} scroll={false} className="font-semibold underline underline-offset-4" data-testid="all-notes-link">
            All {notes.length} notes
          </Link>
        </p>
      ) : null}
    </Card>
  );
}

export function NoteRow({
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
    <li className="border-t border-divider py-3 first:border-t-0" data-testid="note">
      <div className="flex flex-wrap items-center gap-x-1 text-[13px] font-semibold text-text-muted">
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
