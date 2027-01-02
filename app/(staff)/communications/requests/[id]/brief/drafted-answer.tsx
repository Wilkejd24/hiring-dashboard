"use client";

import { LoaderCircle, Sparkles, Undo2 } from "@/components/icons/icons";
import { button, textarea } from "@/components/controls/styles";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox } from "@/components/forms/form-messages";
import type { Drafting } from "@/data/access/communications-design";
import { BRIEF_NAMES, BRIEF_TEXT_MAX } from "@/data/communications/design";
import type { useDraft } from "./use-draft";

type Props = {
  value: string;
  onChange: (words: string) => void;
  drafting: Drafting;
  draft: ReturnType<typeof useDraft>;
  /** There is a draft to take away again. */
  canPutBack: boolean;
  copy: React.ReactNode;
  problem: React.ReactNode;
};

const small = `${button({ variant: "secondary", size: "sm" })} min-h-11`;

/** "What are you looking for?", with an AI draft of it (story 22.15). */
export function DraftedAnswer({ value, onChange, drafting, draft, canPutBack, copy, problem }: Props) {
  const putBack = canPutBack ? (
    <button type="button" className={`${small} max-[759px]:w-full`} disabled={draft.drafting} onClick={draft.putBack}>
      <Undo2 size={14} />
      Put back what was here
    </button>
  ) : null;
  return (
    <div className="flex flex-col gap-1.5 px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor="brief-description" className="text-sm font-semibold">
          {BRIEF_NAMES.description}
        </label>
        {drafting === "ready" && !(draft.fresh && canPutBack) ? (
          <button type="button" className={small} disabled={draft.drafting} onClick={draft.start}>
            <Sparkles size={14} />
            Draft the brief with AI
          </button>
        ) : null}
      </div>
      {draft.fresh && canPutBack ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-(--radius) bg-accent-soft p-3 text-accent-soft-text">
          <p className="m-0 flex items-center gap-2 text-sm font-semibold">
            <Sparkles size={16} className="shrink-0" />
            AI draft. Check every line before saving.
          </p>
          {putBack}
        </div>
      ) : (
        putBack && <div className="flex">{putBack}</div>
      )}
      <div className="flex items-start gap-2 max-[759px]:flex-col">
        <textarea
          id="brief-description"
          className={`${textarea} field-sizing-content max-h-[70vh] min-h-28 text-base ${draft.drafting ? "bg-surface-subtle text-text-muted" : ""}`}
          rows={4}
          value={value}
          maxLength={BRIEF_TEXT_MAX}
          readOnly={draft.drafting}
          aria-busy={draft.drafting}
          onChange={(e) => onChange(e.target.value)}
        />
        {copy}
      </div>
      {/* Always there, so what is put in it is read out. */}
      <p role="status" className="m-0 flex items-center gap-2 text-sm font-semibold text-accent empty:hidden">
        {draft.drafting ? (
          <>
            <LoaderCircle size={16} className="shrink-0 motion-safe:animate-spin" />
            Drafting… This can take up to a minute.
          </>
        ) : null}
      </p>
      {draft.failed ? (
        <div className="flex flex-col items-start gap-2">
          <div className="self-stretch">
            <ErrorBox>{draft.failed}</ErrorBox>
          </div>
          <button type="button" className={small} onClick={draft.start}>
            Try again
          </button>
        </div>
      ) : null}
      {drafting === "nothing" ? <p className="m-0 text-sm text-text-muted">There is nothing to draft from yet.</p> : null}
      {problem}
      <Dialog open={draft.asking !== ""} onClose={draft.keep} title="Put an AI draft in place of what’s here?">
        <p className="m-0 text-sm">{draft.asking} You can put it back afterwards.</p>
        <div className="mt-4 flex justify-end gap-2 max-[759px]:flex-col-reverse">
          <button type="button" className={`${button({ variant: "secondary" })} min-h-11`} onClick={draft.keep}>
            Keep what’s here
          </button>
          <button type="button" className={`${button()} min-h-11`} onClick={draft.run}>
            Draft it
          </button>
        </div>
      </Dialog>
    </div>
  );
}
