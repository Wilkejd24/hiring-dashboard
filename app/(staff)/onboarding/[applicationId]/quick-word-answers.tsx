"use client";

import { useState, useTransition } from "react";
import type { NewHire } from "@/data/access/onboarding-staff";
import { QUICK_WORD_QUESTIONS } from "@/data/hiring/quick-word-model";
import { formatDay } from "@/components/formatting/format";
import { announceSaved } from "@/components/display/saved-message";
import { ErrorBox } from "@/components/forms/form-messages";
import { textButton } from "@/components/controls/styles";
import { markAnswerReadAction } from "./actions";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

type Answers = NonNullable<NewHire["answers"]>;

/** Story 20.4, "A quick word" on the person page: each question with the hire's answer and day. */
export function QuickWordAnswers({ applicationId, firstName, answers, canMarkRead }: { applicationId: string; firstName: string; answers: Answers; canMarkRead: boolean }) {
  return (
    <section className="flex flex-col gap-2.5" aria-labelledby="quick-word" data-testid="new-hire-quick-word">
      <h2 id="quick-word" className="m-0">
        A quick word
      </h2>
      <ul className="m-0 list-none divide-y divide-divider rounded-(--radius-lg) border border-border bg-surface p-0 shadow-card">
        {answers.length === 0 ? (
          <li className="px-5 py-3.5 text-sm text-text-muted max-[759px]:px-4">No answer yet.</li>
        ) : (
          answers.map((a) => <Answer key={a.question} applicationId={applicationId} firstName={firstName} answer={a} canMarkRead={canMarkRead} />)
        )}
      </ul>
    </section>
  );
}

function Answer({ applicationId, firstName, answer: a, canMarkRead }: { applicationId: string; firstName: string; answer: Answers[number]; canMarkRead: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();

  function markRead() {
    setError(null);
    startSaving(async () => {
      try {
        const result = await markAnswerReadAction({ applicationId, question: a.question, answeredAt: a.answeredAt.toISOString() });
        if (result.ok) announceSaved("Marked as read");
        else setError(result.error.message);
      } catch {
        setError(COULD_NOT_SAVE);
      }
    });
  }

  return (
    <li className="px-5 py-3.5 max-[759px]:px-4" data-testid="quick-word-row">
      <p className="m-0 font-semibold">“{QUICK_WORD_QUESTIONS[a.question]}”</p>
      <p className="m-0 whitespace-pre-line break-words text-sm text-text-muted">
        {firstName} answered: {a.body}
      </p>
      <p className="m-0 text-sm text-text-muted">{formatDay(a.answeredAt)}</p>
      {canMarkRead && !a.readAt ? (
        <button type="button" className={`${textButton} -ml-3 mt-1 min-h-11`} disabled={saving} onClick={markRead} data-testid="quick-word-read">
          Mark as read
        </button>
      ) : null}
      {error ? <ErrorBox>{error}</ErrorBox> : null}
    </li>
  );
}
