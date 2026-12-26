"use client";

import { useState, useTransition } from "react";
import { ANSWER_MAX, GOOD_TO_KNOW_MAX, QUESTION_MAX, type GoodToKnowItem } from "@/data/hiring/hire-page-model";
import { announceSaved } from "@/components/display/saved-message";
import { ErrorBox } from "@/components/forms/form-messages";
import { inputClass, primaryButton, secondaryButton, textButton } from "@/components/controls/styles";
import { useChanged, useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { saveGoodToKnowAction } from "../actions";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

const written = (item: GoodToKnowItem) => item.question.trim() !== "" || item.answer.trim() !== "";

/** Story 20.1: the questions and answers every new hire sees, edited as one list and saved together. */
export function GoodToKnowForm({ items: saved, updatedAt }: { items: GoodToKnowItem[]; updatedAt: string | null }) {
  const [items, setItems] = useState(saved);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [kept, setKept] = useState(saved);
  useUnsavedGuard(useChanged(items.filter(written), kept.filter(written)) && !pending, "Discard your changes to Good to know?");
  const set = (i: number, patch: Partial<GoodToKnowItem>) => setItems((all) => all.map((it, j) => (j === i ? { ...it, ...patch } : it)));
  const move = (i: number) =>
    setItems((all) => {
      const next = [...all];
      [next[i - 1], next[i]] = [next[i], next[i - 1]];
      return next;
    });

  function save(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    start(async () => {
      try {
        const result = await saveGoodToKnowAction(items, updatedAt);
        if (result.ok) {
          setKept(items);
          announceSaved("Good to know saved");
        } else {
          // One message for the list: the first thing wrong with any question or answer.
          setError(result.error.fields?.items ?? result.error.message);
        }
      } catch {
        setError(COULD_NOT_SAVE);
      }
    });
  }

  return (
    <form onSubmit={save} noValidate className="flex flex-col gap-3" data-testid="good-to-know">
      {items.length > 0 ? (
        <ol className="m-0 flex list-none flex-col gap-3 p-0">
          {items.map((item, i) => (
            <li key={i} className="flex flex-col gap-1 rounded-(--radius-lg) border border-border bg-surface p-4 shadow-card" data-testid="good-to-know-item">
              <label htmlFor={`know-q-${i}`} className="text-sm font-semibold">
                Question {i + 1}
              </label>
              <input id={`know-q-${i}`} className={`${inputClass} min-h-11`} value={item.question} maxLength={QUESTION_MAX} disabled={pending} onChange={(e) => set(i, { question: e.target.value })} />
              <label htmlFor={`know-a-${i}`} className="mt-2 text-sm font-semibold">
                Answer {i + 1}
              </label>
              <textarea id={`know-a-${i}`} rows={3} className={inputClass} value={item.answer} maxLength={ANSWER_MAX} disabled={pending} onChange={(e) => set(i, { answer: e.target.value })} />
              <div className="mt-1 flex flex-wrap justify-end gap-2">
                {i > 0 ? (
                  <button type="button" className={`${textButton} min-h-11`} disabled={pending} onClick={() => move(i)}>
                    Move up<span className="sr-only">: question {i + 1}</span>
                  </button>
                ) : null}
                <button type="button" className={`${textButton} min-h-11`} disabled={pending} onClick={() => setItems((all) => all.filter((_, j) => j !== i))}>
                  Remove<span className="sr-only">: question {i + 1}</span>
                </button>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm">No questions yet, so new hires don&apos;t see this section.</p>
      )}
      {error ? <ErrorBox>{error}</ErrorBox> : null}
      <div className="flex flex-wrap gap-2">
        {items.length < GOOD_TO_KNOW_MAX ? (
          <button type="button" className={`${secondaryButton} min-h-11`} disabled={pending} onClick={() => setItems((all) => [...all, { question: "", answer: "" }])}>
            Add a question
          </button>
        ) : null}
        <button type="submit" className={`${primaryButton} min-h-11`} disabled={pending}>
          {pending ? "Saving…" : "Save Good to know"}
        </button>
      </div>
    </form>
  );
}
