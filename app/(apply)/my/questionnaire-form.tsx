"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { answerField } from "@/src/hiring/answers";
import { LONG_ANSWER_MAX, SHORT_ANSWER_MAX } from "@/src/hiring/setup-text";
import type { StepQuestion } from "@/src/hiring/setup-definition";
import { readDraft, writeDraft } from "./drafts";

type Answer = { ok: true } | { ok: false; error: { code: string; message: string; fields?: Record<string, string> } };

const input = "block min-h-11 w-full rounded-(--radius) border border-border bg-surface px-3 py-2 text-base text-text placeholder:text-text-muted hover:border-border-strong focus:border-brand aria-[invalid=true]:border-danger-solid";

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="mt-1 border-l-4 border-danger-solid pl-2 text-sm font-semibold text-text">
      {message}
    </p>
  );
}

/**
 * E04-REQ-29..31: the questionnaire on the applicant's own page. Answers are
 * kept on the device as they are typed (localStorage, keyed by application
 * and step, for at most 7 days) and cleared once sent or refused as final. Posts JSON `{answers}` to `/my/steps/<stepId>`;
 * answers are plain text. Sent is final (D9).
 */
export function QuestionnaireForm({ applicationId, stepId, questions }: { applicationId: string; stepId: string; questions: StepQuestion[] }) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  // E04-REQ-30: restore what was typed before a reload.
  useEffect(() => {
    const draft = readDraft(applicationId, stepId);
    for (const q of questions) {
      const key = answerField(q.id);
      const el = form.current?.elements.namedItem(key);
      if (el instanceof HTMLTextAreaElement && typeof draft[key] === "string" && el.value === "") el.value = draft[key];
    }
  }, [applicationId, stepId, questions]);

  function values(): Record<string, string> {
    const data = new FormData(form.current ?? undefined);
    const out: Record<string, string> = {};
    for (const q of questions) out[answerField(q.id)] = String(data.get(answerField(q.id)) ?? "");
    return out;
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const answers = values();
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/my/steps/${stepId}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ answers }),
      });
      const answer = (await response.json().catch(() => null)) as Answer | null;
      if (answer?.ok) {
        writeDraft(applicationId, stepId, null);
        setFields({});
        router.refresh();
        return;
      }
      if (response.status === 409) {
        // Already sent, or the application closed: the draft can never be sent.
        writeDraft(applicationId, stepId, null);
        router.refresh();
      }
      setFields(answer?.error.fields ?? {});
      setError(answer?.error.message ?? "We couldn't send your answers. Try again in a few minutes.");
    } catch {
      setError("We couldn't send your answers. Check your connection and try again. Your answers are kept on this device.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form ref={form} onSubmit={onSubmit} onInput={() => writeDraft(applicationId, stepId, values())} noValidate className="mt-4 flex flex-col gap-4" data-testid="questionnaire-form">
      {questions.map((q) => {
        const key = answerField(q.id);
        const id = `answer-${q.id}`;
        const describedBy = [q.help ? `${id}-help` : null, fields[key] ? `${key}-error` : null].filter(Boolean).join(" ") || undefined;
        return (
          <div key={q.id}>
            <label htmlFor={id} className="mb-1 block text-sm font-semibold">
              {q.label} {q.required ? null : <span className="font-normal text-text-muted">(optional)</span>}
            </label>
            {q.help ? (
              <p id={`${id}-help`} className="mb-1 text-sm text-text-muted">
                {q.help}
              </p>
            ) : null}
            <textarea
              id={id}
              name={key}
              rows={q.long ? 6 : 2}
              required={q.required}
              maxLength={q.long ? LONG_ANSWER_MAX : SHORT_ANSWER_MAX}
              className={input}
              aria-invalid={fields[key] ? true : undefined}
              aria-describedby={describedBy}
            />
            <FieldError id={`${key}-error`} message={fields[key]} />
          </div>
        );
      })}
      <p className="text-sm text-text-muted">Your answers are kept on this device until you send them. Once sent, they can&apos;t be changed.</p>
      {error ? (
        <div role="alert" className="rounded-(--radius) border border-l-4 border-danger-solid bg-danger-bg px-3 py-2.5 text-sm" data-testid="questionnaire-error">
          {error}
        </div>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="min-h-11 w-full rounded-(--radius) border border-accent bg-accent px-4 text-base font-semibold text-white enabled:hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
      >
        {pending ? "Sending…" : "Send answers"}
      </button>
    </form>
  );
}
