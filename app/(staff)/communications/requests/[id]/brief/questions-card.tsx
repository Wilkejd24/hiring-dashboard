"use client";

import { useState } from "react";
import { Sparkles } from "@/components/icons/icons";
import { button, input, textarea } from "@/components/controls/styles";
import { ErrorBox } from "@/components/forms/form-messages";
import { useSave } from "@/components/forms/use-save";
import { useUnsavedGuard } from "@/components/unsaved-work/leaving";
import type { DraftQuestion } from "@/data/communications/design";
import { REQUEST_NOTE_MAX } from "@/data/communications/model";
import { LINE_MAX } from "@/data/communications/question";
import { askAfterYesAction } from "../../actions";

const card = "flex flex-col gap-3 rounded-(--radius-lg) border border-border bg-surface p-4 shadow-card";

type Props = {
  requestId: string;
  asker: string;
  canAsk: boolean;
  questions: DraftQuestion[];
  onChange: (questions: DraftQuestion[]) => void;
  /** Null when drafting isn't offered. */
  again: (() => void) | null;
  drafting: boolean;
};

/** Story 22.15: what a designer may still ask, with a line for each answer if it is known. */
export function QuestionsCard({ requestId, asker, canAsk, questions, onChange, again, drafting }: Props) {
  const [asking, setAsking] = useState(false);
  const open = questions.filter((q) => !q.answer.trim());
  if (asking) return <AskTheRest requestId={requestId} asker={asker} words={open.map((q) => q.question).join("\n")} back={() => setAsking(false)} />;
  return (
    <section aria-labelledby="still-ask" className={card} data-testid="questions">
      <h2 id="still-ask" className="m-0 text-base">
        What a designer may still ask
      </h2>
      <p className="m-0 text-sm text-text-muted">These answers aren’t in the request.</p>
      {questions.map((q, i) => (
        <label key={q.question} className="flex flex-col gap-1.5 text-sm font-semibold">
          {q.question}
          <input
            className={`${input} min-h-11 text-base font-normal`}
            value={q.answer}
            maxLength={LINE_MAX}
            placeholder="Your answer, if you know it"
            readOnly={drafting}
            onChange={(e) => onChange(questions.map((was, at) => (at === i ? { ...was, answer: e.target.value } : was)))}
          />
        </label>
      ))}
      <div className="flex flex-col items-start gap-1">
        {again ? (
          <button type="button" className={`${button({ variant: "secondary" })} min-h-11`} disabled={drafting} onClick={again}>
            <Sparkles size={16} />
            Draft again with these
          </button>
        ) : null}
        {canAsk && open.length > 0 ? (
          <button type="button" className={`${button({ variant: "ghost" })} min-h-11 text-accent`} disabled={drafting} onClick={() => setAsking(true)}>
            Ask {asker} the rest
          </button>
        ) : null}
      </div>
    </section>
  );
}

/** Sends the question; the brief on the page, saved or not, stays as it is. */
function AskTheRest({ requestId, asker, words, back }: { requestId: string; asker: string; words: string; back: () => void }) {
  const [body, setBody] = useState(words);
  const { save, pending, error } = useSave();
  useUnsavedGuard(body !== words && !pending, "Discard your unsaved message?");
  return (
    <section className={card} data-testid="ask-the-rest">
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        What do you need to know from {asker}?
        <textarea className={`${textarea} field-sizing-content text-base font-normal`} rows={3} value={body} maxLength={REQUEST_NOTE_MAX} autoFocus onChange={(e) => setBody(e.target.value)} aria-invalid={error?.fields.note ? true : undefined} />
      </label>
      {error?.fields.note ? (
        <span role="alert" className="text-[13px] font-semibold text-danger-text">
          {error.fields.note}
        </span>
      ) : null}
      <p className="m-0 text-[13px] text-text-muted">{asker} sees it on their Home page and can write back.</p>
      {error && !error.fields.note ? <ErrorBox>{error.message}</ErrorBox> : null}
      <div className="flex gap-2">
        <button type="button" disabled={pending} className={`${button()} min-h-11`} onClick={() => save(() => askAfterYesAction(requestId, body), "Question sent", back)}>
          {pending ? "Sending…" : "Send the question"}
        </button>
        <button type="button" disabled={pending} className={`${button({ variant: "ghost" })} min-h-11`} onClick={back}>
          Back
        </button>
      </div>
    </section>
  );
}
