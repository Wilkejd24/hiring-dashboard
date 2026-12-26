"use client";

import { useState, type FormEvent } from "react";
import { QUICK_WORD_MAX, QUICK_WORD_QUESTIONS } from "@/data/hiring/quick-word-model";
import type { QuickWordCard as Card } from "@/data/hiring/quick-word";

const button = "flex min-h-12 w-full items-center justify-center rounded-(--radius) px-4 text-base font-semibold disabled:cursor-not-allowed disabled:opacity-60";

/**
 * Story 20.4, "A quick word": one question, a box and Send. Never required and not a task. `preview` is the staff's
 * "See their page": the same card, unable to send. What is typed stays when a send fails.
 */
export function QuickWord({ card, preview = false }: { card: Card; preview?: boolean }) {
  const [saved, setSaved] = useState<{ question: string; answer: string } | null>(null);
  const [changing, setChanging] = useState(false);
  const [text, setText] = useState(card.answer ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const answer = saved?.question === card.question ? saved.answer : card.answer;
  const question = QUICK_WORD_QUESTIONS[card.question];
  // Closed and never answered: nothing to show.
  if (!card.open && answer === null) return null;

  async function send(event: FormEvent) {
    event.preventDefault();
    if (pending || preview) return;
    setPending(true);
    setError(null);
    const failed = "We couldn't send this. Try again.";
    try {
      const response = await fetch("/my/quick-word", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: card.question, answer: text }) });
      const result = (await response.json().catch(() => null)) as { ok: true } | { ok: false; error: { message: string } } | null;
      if (result?.ok) {
        setSaved({ question: card.question, answer: text.trim() });
        setChanging(false);
      } else setError(result ? result.error.message : failed);
    } catch {
      setError(failed);
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="rounded-(--radius-lg) border border-border bg-surface p-5 shadow-card" aria-labelledby="quick-word-title" data-testid="quick-word">
      <h2 id="quick-word-title" className="break-words text-xl">
        {question}
      </h2>
      {answer !== null && !changing ? (
        <div role="status">
          <p className="mt-2 font-semibold">Thank you.</p>
          <p className="whitespace-pre-line break-words" data-testid="quick-word-answer">
            {answer}
          </p>
          {card.open ? (
            <button
              type="button"
              disabled={preview}
              className="mt-1 inline-flex min-h-11 items-center font-semibold underline underline-offset-4 disabled:opacity-60"
              onClick={() => {
                setText(answer);
                setError(null);
                setChanging(true);
              }}
              data-testid="quick-word-change"
            >
              Change
            </button>
          ) : null}
        </div>
      ) : (
        <form onSubmit={send} noValidate className="mt-3 flex flex-col gap-2">
          <textarea
            className="block min-h-24 w-full rounded-(--radius) border border-border bg-surface px-3 py-2 text-base text-text hover:border-border-strong focus:border-brand disabled:opacity-60"
            aria-labelledby="quick-word-title"
            aria-describedby="quick-word-to"
            maxLength={QUICK_WORD_MAX}
            rows={3}
            value={text}
            disabled={preview}
            onChange={(e) => setText(e.target.value)}
            data-testid="quick-word-box"
          />
          <p id="quick-word-to" className="text-sm text-text-muted">
            Goes to the staff who are helping you start.
          </p>
          {error ? (
            <div role="alert" className="rounded-(--radius) border border-l-4 border-danger-solid bg-danger-bg px-3 py-2.5 text-sm" data-testid="quick-word-error">
              {error}
            </div>
          ) : null}
          <button type="submit" className={`${button} border border-border-strong bg-surface text-text enabled:hover:bg-surface-subtle`} disabled={preview || pending || text.trim() === ""} data-testid="quick-word-send">
            {pending ? "Sending…" : "Send"}
          </button>
        </form>
      )}
    </section>
  );
}
