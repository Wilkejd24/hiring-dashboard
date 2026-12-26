"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { addDays } from "@/data/hiring/start-date";
import { announceSaved } from "@/components/display/saved-message";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { inputClass, primaryButton, secondaryButton } from "@/components/controls/styles";
import { useUnsavedGuard, useChanged } from "@/components/unsaved-work/leaving";

export type Problem = { message: string; fields?: Record<string, string> } | null;

type SaveResult = Promise<{ ok: boolean; error?: { message: string; fields?: Record<string, string> } }>;

/** The posted and end date form shared by Mark as posted and Edit (E13-REQ-34). `extra` adds the Other board's name and address. */
export function DatesDialog({
  open,
  title,
  initial,
  onClose,
  onSave,
  saved,
  testId,
  other = false,
  postDays = null,
}: {
  open: boolean;
  title: string;
  initial: { postedOn: string; endsOn: string };
  onClose: () => void;
  onSave: (v: { postedOn: string; endsOn: string; boardName: string; boardUrl: string }) => SaveResult;
  saved: string;
  testId: string;
  other?: boolean;
  /** The board's usual days: while "Ends on" is untouched it follows "Posted on" (E13-REQ-34). */
  postDays?: number | null;
}) {
  const [endsTouched, setEndsTouched] = useState(false);
  const router = useRouter();
  const [postedOn, setPostedOn] = useState(initial.postedOn);
  const [endsOn, setEndsOn] = useState(initial.endsOn);
  const [boardName, setBoardName] = useState("");
  const [boardUrl, setBoardUrl] = useState("");
  const [problem, setProblem] = useState<Problem>(null);
  const [pending, start] = useTransition();
  useUnsavedGuard(useChanged({ postedOn, endsOn, boardName, boardUrl }) && open && !pending, "Discard these unsaved dates?");
  const ids = useId();
  const fieldError = (k: string) => problem?.fields?.[k];

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setProblem(null);
    start(async () => {
      const result = await onSave({ postedOn, endsOn, boardName, boardUrl });
      if (!result.ok) {
        setProblem({ message: result.error?.message ?? "Couldn't save.", fields: result.error?.fields });
        return;
      }
      announceSaved(saved);
      onClose();
      router.refresh();
    });
  }
  return (
    <Dialog open={open} onClose={onClose} title={title} testId={testId}>
      <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
        {other ? (
          <>
            <div>
              <label htmlFor={`${ids}-name`} className="mb-1 block text-sm font-semibold">
                Board name
              </label>
              <input id={`${ids}-name`} className={inputClass} value={boardName} onChange={(e) => setBoardName(e.target.value)} maxLength={80} aria-invalid={Boolean(fieldError("boardName"))} aria-describedby={`${ids}-name-err`} data-testid="other-name" />
              <FieldError id={`${ids}-name-err`} message={fieldError("boardName")} />
            </div>
            <div>
              <label htmlFor={`${ids}-url`} className="mb-1 block text-sm font-semibold">
                Web address (optional)
              </label>
              <input id={`${ids}-url`} className={inputClass} value={boardUrl} onChange={(e) => setBoardUrl(e.target.value)} maxLength={500} inputMode="url" aria-invalid={Boolean(fieldError("boardUrl"))} aria-describedby={`${ids}-url-err`} data-testid="other-url" />
              <FieldError id={`${ids}-url-err`} message={fieldError("boardUrl")} />
            </div>
          </>
        ) : null}
        <div>
          <label htmlFor={`${ids}-posted`} className="mb-1 block text-sm font-semibold">
            Posted on
          </label>
          <input id={`${ids}-posted`} type="date" className={inputClass} value={postedOn} onChange={(e) => {
              setPostedOn(e.target.value);
              if (!endsTouched && postDays && /^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) setEndsOn(addDays(e.target.value, postDays));
            }} aria-invalid={Boolean(fieldError("postedOn"))} aria-describedby={`${ids}-posted-err`} data-testid="post-posted-on" />
          <FieldError id={`${ids}-posted-err`} message={fieldError("postedOn")} />
        </div>
        <div>
          <label htmlFor={`${ids}-ends`} className="mb-1 block text-sm font-semibold">
            Ends on (optional)
          </label>
          <input id={`${ids}-ends`} type="date" className={inputClass} value={endsOn} onChange={(e) => {
              setEndsTouched(true);
              setEndsOn(e.target.value);
            }} aria-invalid={Boolean(fieldError("endsOn"))} aria-describedby={`${ids}-ends-err`} data-testid="post-ends-on" />
          <FieldError id={`${ids}-ends-err`} message={fieldError("endsOn")} />
        </div>
        {problem && !problem.fields ? <ErrorBox>{problem.message}</ErrorBox> : null}
        <div className="mt-2 flex justify-end gap-2">
          <button type="button" className={secondaryButton} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primaryButton} disabled={pending} data-testid="post-save">
            Save
          </button>
        </div>
      </form>
    </Dialog>
  );
}
