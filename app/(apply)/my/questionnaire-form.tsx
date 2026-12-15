"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { answerField } from "@/src/hiring/answers";
import { LONG_ANSWER_MAX, SHORT_ANSWER_MAX, type StepQuestion } from "@/src/hiring/setup-definition";

type Answer = { ok: true } | { ok: false; error: { code: string; message: string; fields?: Record<string, string> } };

const input = "block min-h-11 w-full rounded-md border border-[#cfc4ad] bg-white px-3 py-2 text-base text-charcoal";

/** E04-REQ-30: where the unsent answers are kept on this device. */
export const draftKey = (stepId: string) => `hd-step-draft:${stepId}`;

function readDraft(stepId: string): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(draftKey(stepId));
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === "object" ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function writeDraft(stepId: string, values: Record<string, string> | null) {
  try {
    if (values) window.localStorage.setItem(draftKey(stepId), JSON.stringify(values));
    else window.localStorage.removeItem(draftKey(stepId));
  } catch {
    // Storage unavailable (private mode, full): the form still works without the draft.
  }
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="mt-1 border-l-4 border-clay pl-2 text-sm font-semibold text-charcoal">
      {message}
    </p>
  );
}

/**
 * E04-REQ-29..31: the questionnaire on the applicant's own page. Answers are
 * kept on the device as they are typed (localStorage, keyed by the step id)
 * and cleared once sent. Posts JSON `{answers}` to `/my/steps/<stepId>`;
 * answers are plain text. Sent is final (D9).
 */
export function QuestionnaireForm({ stepId, questions }: { stepId: string; questions: StepQuestion[] }) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  // E04-REQ-30: restore what was typed before a reload.
  useEffect(() => {
    const draft = readDraft(stepId);
    for (const q of questions) {
      const key = answerField(q.id);
      const el = form.current?.elements.namedItem(key);
      if (el instanceof HTMLTextAreaElement && typeof draft[key] === "string" && el.value === "") el.value = draft[key];
    }
  }, [stepId, questions]);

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
        writeDraft(stepId, null);
        setFields({});
        router.refresh();
        return;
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
    <form ref={form} onSubmit={onSubmit} onInput={() => writeDraft(stepId, values())} noValidate className="mt-4 flex flex-col gap-4" data-testid="questionnaire-form">
      {questions.map((q) => {
        const key = answerField(q.id);
        const id = `answer-${q.id}`;
        const describedBy = [q.help ? `${id}-help` : null, fields[key] ? `${key}-error` : null].filter(Boolean).join(" ") || undefined;
        return (
          <div key={q.id}>
            <label htmlFor={id} className="mb-1 block text-sm font-semibold">
              {q.label} {q.required ? null : <span className="font-normal text-[#6d6a66]">(optional)</span>}
            </label>
            {q.help ? (
              <p id={`${id}-help`} className="mb-1 text-sm text-[#6d6a66]">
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
      <p className="text-sm text-[#6d6a66]">Your answers are kept on this device until you send them. Once sent, they can&apos;t be changed.</p>
      {error ? (
        <div role="alert" className="rounded-md border border-l-4 border-clay bg-[color-mix(in_srgb,var(--ccc-clay)_12%,white)] px-3 py-2.5 text-sm" data-testid="questionnaire-error">
          {error}
        </div>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="min-h-11 w-full rounded-md border border-terracotta bg-terracotta px-4 text-base font-bold text-white enabled:hover:bg-terracotta-hover disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
      >
        {pending ? "Sending…" : "Send answers"}
      </button>
    </form>
  );
}
