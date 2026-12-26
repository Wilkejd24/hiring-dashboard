"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox } from "@/components/forms/form-messages";
import { inputClass, primaryButton, secondaryButton, textButton } from "@/components/controls/styles";
import { useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { textarea } from "@/components/controls/styles";
import { PIECE_TEXT_MAX, type PostPiece } from "@/data/hiring/role-posts-model";
import type { PieceView } from "@/data/hiring/role-posts-view";
import { savePostTextAction } from "./actions";
import { RowMenu } from "./row-menu";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

/** Writing the kit and posts, seen from the page: what is running, and whether the person has started using the text. */

type Request = { mode: "auto" } | { mode: "again"; piece: PostPiece } | { mode: "other"; request: string };
type Running = Request["mode"] | null;
type Answer = { ok: true; data: { wrote: boolean; skip?: string } } | { ok: false; error: { message: string } };

type Writing = {
  roleId: string;
  /** AI writing is set up and the role can be posted. */
  available: boolean;
  running: Running;
  problem: string | null;
  /** New text arrived after the person started editing or copying. */
  waiting: boolean;
  show: () => void;
  write: (r: Request) => Promise<boolean>;
  touch: () => void;
};

const Context = createContext<Writing | null>(null);

export function useWriting(): Writing {
  const value = useContext(Context);
  if (!value) throw new Error("useWriting outside WritingProvider");
  return value;
}

const BUSY_RETRIES = 20;
const BUSY_WAIT_MS = 5000;

export function WritingProvider({ roleId, available, due, children }: { roleId: string; available: boolean; due: boolean; children: ReactNode }) {
  const router = useRouter();
  const [running, setRunning] = useState<Running>(due ? "auto" : null);
  const [problem, setProblem] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(false);
  const touched = useRef(false);
  const started = useRef(false);
  const inFlight = useRef(false);

  const write = useCallback(
    async (request: Request): Promise<boolean> => {
      if (inFlight.current) return false;
      inFlight.current = true;
      // Asking for new text is consent to see it; only the background write holds back.
      if (request.mode !== "auto") touched.current = false;
      setRunning(request.mode);
      setProblem(null);
      try {
        for (let attempt = 0; ; attempt++) {
          const response = await fetch(`/roles/${roleId}/boards/write`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(request) });
          const answer = (await response.json()) as Answer;
          if (!answer.ok) {
            setProblem(answer.error.message);
            return false;
          }
          // Another tab, or the run started when the role was saved, is writing: wait for it.
          if (answer.data.skip === "busy" && attempt < BUSY_RETRIES) {
            await new Promise((done) => window.setTimeout(done, BUSY_WAIT_MS));
            continue;
          }
          if (answer.data.skip === "busy") {
            setProblem("Still writing. Reload in a minute.");
            return false;
          }
          if (request.mode === "auto" && touched.current) setWaiting(true);
          else router.refresh();
          return true;
        }
      } catch {
        setProblem("The writing didn't work. Check your connection and try again.");
        return false;
      } finally {
        inFlight.current = false;
        setRunning(null);
      }
    },
    [roleId, router],
  );

  useEffect(() => {
    if (!due || started.current) return;
    started.current = true;
    void write({ mode: "auto" });
  }, [due, write]);

  const value: Writing = {
    roleId,
    available,
    running,
    problem,
    waiting,
    show: () => {
      setWaiting(false);
      router.refresh();
    },
    write,
    touch: () => {
      touched.current = true;
    },
  };
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

/** The quiet line above the kit: writing, ready, or why it didn't work. */
export function WritingStatus() {
  const { running, problem, waiting, show } = useWriting();
  return (
    <div role="status" className="text-sm text-text-muted empty:hidden" data-testid="writing-status">
      {running ? <p>Writing your posts…</p> : null}
      {problem ? <p>{problem}</p> : null}
      {waiting ? (
        <p className="flex flex-wrap items-center gap-x-2">
          New text is ready.
          <button type="button" className={`${textButton} max-[759px]:min-h-11`} onClick={show} data-testid="writing-show">
            Show it
          </button>
        </p>
      ) : null}
    </div>
  );
}

export type Editor = {
  editing: boolean;
  draft: string;
  setDraft: (t: string) => void;
  /** What Copy takes: the draft while editing. */
  text: string;
  start: () => void;
  cancel: () => void;
  save: () => Promise<void>;
  revert: () => Promise<void>;
  saving: boolean;
  error: string | null;
};

export function useEditor(piece: PostPiece, view: PieceView): Editor {
  const { roleId, touch } = useWriting();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(view.text);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mayDrop = useUnsavedGuard(editing && draft.trim() !== view.text.trim() && !saving, "Discard your unsaved text?");

  async function send(text: string | null) {
    setSaving(true);
    setError(null);
    try {
      const result = await savePostTextAction(roleId, piece, text);
      if (!result.ok) return setError(result.error.message);
      setEditing(false);
      router.refresh();
    } catch {
      setError(COULD_NOT_SAVE);
    } finally {
      setSaving(false);
    }
  }
  return {
    editing,
    draft,
    setDraft,
    text: editing ? draft : view.text,
    start: () => {
      if (!mayDrop()) return;
      touch();
      setDraft(view.text);
      setError(null);
      setEditing(true);
    },
    cancel: () => setEditing(false),
    save: () => (draft.trim() === view.text.trim() ? Promise.resolve(setEditing(false)) : send(draft)),
    revert: () => (mayDrop() ? send(null) : Promise.resolve()),
    saving,
    error,
  };
}

/** The piece's ⋯ menu: Edit, and Write again (which asks first when the text was edited). */
export function PieceMenu({ piece, name, view, editor, disabled }: { piece: PostPiece; name: string; view: PieceView; editor: Editor; disabled?: boolean }) {
  const { available, running, write } = useWriting();
  const [confirm, setConfirm] = useState(false);
  const again = () => void write({ mode: "again", piece });
  return (
    <>
      <RowMenu
        label={`More for ${name}`}
        testId={`${piece}-menu`}
        items={[
          { label: "Edit", testId: `${piece}-edit`, disabled, onSelect: editor.start },
          ...(available ? [{ label: "Write again", testId: `${piece}-again`, disabled: disabled || running !== null, onSelect: () => (view.edited ? setConfirm(true) : again()) }] : []),
          ...(view.edited ? [{ label: "Undo my changes", testId: `${piece}-revert`, disabled, onSelect: () => void editor.revert() }] : []),
        ]}
      />
      <Dialog open={confirm} onClose={() => setConfirm(false)} title="Replace your changes?" testId={`${piece}-confirm`}>
        <p className="text-sm">Writing again replaces the text you changed.</p>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className={secondaryButton} onClick={() => setConfirm(false)}>
            Cancel
          </button>
          <button
            type="button"
            className={primaryButton}
            data-testid={`${piece}-confirm-again`}
            onClick={() => {
              setConfirm(false);
              editor.cancel();
              again();
            }}
          >
            Write again
          </button>
        </div>
      </Dialog>
    </>
  );
}

/** "The job page has changed": shown under text a person edited or asked for before the change. */
export function StaleNote({ piece, view, editor }: { piece: PostPiece; view: PieceView; editor: Editor }) {
  const { write } = useWriting();
  if (!view.stale) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-2 text-[13px] text-text-muted" data-testid={`${piece}-stale`}>
      The job page has changed since this was written.
      <button type="button" className={`${textButton} max-[759px]:min-h-11`} disabled={editor.saving} onClick={() => void (view.edited ? editor.revert() : write({ mode: "again", piece }))} data-testid={`${piece}-use-new`}>
        Use the new version
      </button>
    </p>
  );
}

export function EditBox({ piece, label, editor, rows = 8 }: { piece: PostPiece; label: string; editor: Editor; rows?: number }) {
  const id = useId();
  return (
    <div className="flex w-full flex-col gap-2">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <textarea id={id} className={textarea} rows={rows} maxLength={PIECE_TEXT_MAX} value={editor.draft} onChange={(e) => editor.setDraft(e.target.value)} autoFocus data-testid={`${piece}-input`} />
      {editor.error ? <ErrorBox>{editor.error}</ErrorBox> : null}
      <div className="flex justify-end gap-2">
        <button type="button" className={secondaryButton} onClick={editor.cancel}>
          Cancel
        </button>
        <button type="button" className={primaryButton} disabled={editor.saving} onClick={() => void editor.save()} data-testid={`${piece}-save`}>
          Save
        </button>
      </div>
    </div>
  );
}

/** "Write something else": one more post, asked for in a sentence. */
export function WriteOther() {
  const { running, write, problem } = useWriting();
  const [request, setRequest] = useState("");
  useUnsavedGuard(request.trim() !== "" && running !== "other", "Discard your unsaved request?");
  const id = useId();
  return (
    <form
      className="flex flex-col gap-1 border-t border-divider px-4 py-3"
      onSubmit={(e) => {
        e.preventDefault();
        void write({ mode: "other", request }).then((done) => done && setRequest(""));
      }}
      data-testid="write-other"
    >
      <label htmlFor={id} className="text-sm font-semibold">
        Write something else
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <input id={id} className={`${inputClass} min-w-0 flex-[1_1_14rem]`} value={request} maxLength={300} onChange={(e) => setRequest(e.target.value)} placeholder="A 30-second announcement for Sunday" data-testid="write-other-input" />
        <button type="submit" className={secondaryButton} disabled={running !== null || !request.trim()} data-testid="write-other-go">
          {running === "other" ? "Writing…" : "Write it"}
        </button>
      </div>
      {problem ? <p className="text-[13px] text-text-muted">{problem}</p> : null}
    </form>
  );
}
