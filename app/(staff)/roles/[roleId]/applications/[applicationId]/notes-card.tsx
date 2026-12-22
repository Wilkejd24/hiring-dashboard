"use client";

import { EmptyState } from "@/app/ui/empty-state";
import { NotebookPen } from "@/app/ui/icons";
import { Card } from "@/app/ui/card";
import Link from "@/app/ui/link";
import { useState, useTransition } from "react";
import type { NoteItem } from "@/src/access/candidates";
import { mentionedIds, type Mentionable } from "@/src/hiring/mention-text";
import { noteThreads, type NoteThread } from "@/src/hiring/note-threads";
import { formatDay, formatDayTime } from "../../../../format";
import { editNoteAction, replyToNoteAction, type FormState } from "../../../actions";
import { announceSaved, ErrorBox, FieldError, primaryButton, secondaryButton, textButton, useUnsavedGuard } from "../../../ui";
import { MentionTextarea } from "./mention-textarea";
import { openProfileDialog } from "./profile-dialogs";

const SAVE_FAILED = "Couldn't save. Check your connection and try again.";
const DISCARD = "Discard your unsaved note?";
const inlineAction = "ml-1 px-1 text-[13px] font-semibold text-charcoal underline underline-offset-4";

/**
 * E02-UX-52..56 (story 8: the composer moved to the header's Note dialog): every note newest first, each with its
 * replies (Epic 16 story 7). Edit appears only on the signed-in user's own notes and replies; there is no delete.
 * Leaving with an open edit or reply asks first.
 */
export function NotesCard({
  currentUserId,
  notes,
  canWrite,
  people,
  limit,
  allHref,
}: {
  currentUserId: string;
  notes: NoteItem[];
  canWrite: boolean;
  /** Who "@" offers. */
  people: Mentionable[];
  /** E07-REQ-22: the Overview shows the latest few; the rest are on the Activity tab. */
  limit?: number;
  allHref?: string;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  useUnsavedGuard(editing !== null, DISCARD);
  const threads = noteThreads(notes);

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
      {threads.length === 0 ? (
        <EmptyState icon={<NotebookPen size={20} />} title="No notes yet." />
      ) : (
        <ul className="mt-2">
          {(limit ? threads.slice(0, limit) : threads).map((n) => (
            <NoteRow key={n.id} thread={n} currentUserId={currentUserId} canWrite={canWrite} people={people} editing={editing} setEditing={setEditing} />
          ))}
        </ul>
      )}
      {limit && allHref && threads.length > limit ? (
        <p className="mt-2 text-sm">
          <Link href={allHref} scroll={false} className="font-semibold underline underline-offset-4" data-testid="all-notes-link">
            All {threads.length} notes
          </Link>
        </p>
      ) : null}
    </Card>
  );
}

type RowContext = {
  currentUserId: string;
  canWrite: boolean;
  people: Mentionable[];
  /** The id of the note or reply being edited. */
  editing: string | null;
  setEditing: (id: string | null) => void;
};

/** One note, its replies under it, and the reply box. */
export function NoteRow({ thread, ...ctx }: { thread: NoteThread } & RowContext) {
  const [replying, setReplying] = useState(false);
  const name = thread.authorUserId === ctx.currentUserId ? "your note" : thread.authorName;
  return (
    <li id={`note-${thread.id}`} className="scroll-mt-24 border-t border-divider py-3 first:border-t-0" data-testid="note">
      <NoteEntry note={thread} testId="note" {...ctx} />
      {thread.replies.length > 0 ? (
        <ul className="m-0 mt-2 list-none border-l-2 border-divider pl-3" aria-label="Replies">
          {thread.replies.map((r) => (
            <li key={r.id} id={`note-${r.id}`} className="scroll-mt-24 py-1.5" data-testid="reply">
              <NoteEntry note={r} testId="reply" {...ctx} />
            </li>
          ))}
        </ul>
      ) : null}
      {!ctx.canWrite ? null : replying ? (
        <ReplyForm noteId={thread.id} people={ctx.people} onDone={() => setReplying(false)} />
      ) : (
        <button type="button" className="mt-1 min-h-8 text-[13px] font-semibold text-charcoal underline underline-offset-4 max-[759px]:min-h-11" onClick={() => setReplying(true)}>
          Reply<span className="sr-only"> to {name}</span>
        </button>
      )}
    </li>
  );
}

/** A note's or reply's text and the box that saves it: the same errors and keys for both. */
function NoteForm({
  fieldId,
  label,
  initial,
  people,
  submit,
  submitLabel,
  onDone,
  savedText,
  guard = false,
}: {
  fieldId: string;
  label: string;
  initial: string;
  people: Mentionable[];
  submit: (body: string, mentions: string[]) => Promise<FormState>;
  submitLabel: string;
  onDone: () => void;
  savedText: string;
  /** Ask before leaving with typed text (an open edit is already guarded by its list). */
  guard?: boolean;
}) {
  const [text, setText] = useState(initial);
  const [picked] = useState(() => new Set<string>());
  const [error, setError] = useState<{ message: string; field?: string } | null>(null);
  const [pending, startTransition] = useTransition();
  useUnsavedGuard(guard && text.trim() !== initial.trim(), DISCARD);

  function save() {
    setError(null);
    startTransition(async () => {
      let result: FormState;
      try {
        result = await submit(text, mentionedIds(text, people, picked));
      } catch {
        setError({ message: SAVE_FAILED });
        return;
      }
      if (result?.ok) {
        onDone();
        announceSaved(savedText);
      } else if (result) {
        setError({ message: result.error.message, field: result.error.fields?.body });
      }
    });
  }

  return (
    <form
      className="mt-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) save();
      }}
    >
      <label htmlFor={fieldId} className="sr-only">
        {label}
      </label>
      <MentionTextarea
        id={fieldId}
        rows={3}
        value={text}
        onChange={setText}
        onPick={(id) => picked.add(id)}
        people={people}
        autoFocus
        invalid={Boolean(error?.field)}
        describedBy={error?.field ? `${fieldId}-error` : undefined}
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
          {pending ? `${submitLabel}…` : submitLabel}
        </button>
      </div>
    </form>
  );
}

function ReplyForm({ noteId, people, onDone }: { noteId: string; people: Mentionable[]; onDone: () => void }) {
  return (
    <NoteForm
      fieldId={`note-reply-${noteId}`}
      label="Write a reply"
      initial=""
      guard
      people={people}
      submit={(body, mentions) => replyToNoteAction(noteId, body, mentions)}
      submitLabel="Save reply"
      savedText="Reply saved"
      onDone={onDone}
    />
  );
}

function NoteEntry({ note, testId, currentUserId, canWrite, people, editing, setEditing }: { note: NoteItem; testId: "note" | "reply" } & RowContext) {
  const own = note.authorUserId === currentUserId && canWrite;
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-1 text-[13px] font-semibold text-text-muted">
        <b className="text-charcoal" data-testid={`${testId}-author`}>
          {own ? "You" : note.authorName}
        </b>
        <span>· {formatDayTime(note.createdAt)}</span>
        {note.edited ? <span data-testid={`${testId}-edited`}>· edited {formatDay(note.updatedAt)}</span> : null}
        {own && editing !== note.id ? (
          <button type="button" className={inlineAction} onClick={() => setEditing(note.id)}>
            Edit
          </button>
        ) : null}
      </div>
      {editing === note.id ? (
        <NoteForm
          fieldId={`note-edit-${note.id}`}
          label={testId === "note" ? "Edit your note" : "Edit your reply"}
          initial={note.body}
          people={people}
          submit={(body, mentions) => editNoteAction(note.id, body, mentions)}
          submitLabel="Save"
          savedText={testId === "note" ? "Note saved" : "Reply saved"}
          onDone={() => setEditing(null)}
        />
      ) : (
        <p className="mt-1 whitespace-pre-wrap break-words text-base" data-testid={`${testId}-body`}>
          {note.body}
        </p>
      )}
    </>
  );
}
