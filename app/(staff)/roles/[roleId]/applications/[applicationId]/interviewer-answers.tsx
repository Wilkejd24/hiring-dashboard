"use client";

import { useState, useTransition } from "react";
import { answerRequestAction, replaceInterviewerAction } from "./offer-actions";
import { announceSaved } from "@/components/display/saved-message";
import { ErrorBox } from "@/components/forms/form-messages";
import { inputClass, primaryButton, secondaryButton, textButton } from "@/components/controls/styles";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

export type GroupAnswer = { userId: string; name: string; answer: "confirmed" | "declined" | null; isMe: boolean; replaceable: boolean };

const DONE: Record<string, string> = {
  booked: "Everyone confirmed. Invites sent.",
  waiting: "Saved. Waiting for the others.",
  backup: "Saved. Everyone is asked about the backup time.",
  reopened: "Saved. The candidate will pick again.",
};

/**
 * Story 15.3 (E15-REQ-21, 23): who has and hasn't answered a requested time. Each interviewer has Confirm
 * and "Doesn't work" for themselves; a scheduler can also answer for someone or replace them.
 */
export function InterviewerAnswers({ interviewId, people, canSchedule, passed, replaceWith }: { interviewId: string; people: GroupAnswer[]; canSchedule: boolean; passed: boolean; replaceWith: { id: string; name: string }[] }) {
  const [error, setError] = useState<string | null>(null);
  const [replacing, setReplacing] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function run(call: () => Promise<{ ok: true; data: object } | { ok: false; error: { message: string } }>, done: string) {
    setError(null);
    startTransition(async () => {
      try {
        const result = await call();
        if (!result.ok) return setError(result.error.message);
        const data: { kind?: string; message?: string | null } = result.data;
        if (data.kind === "unbooked") return setError(`Everyone confirmed, but it isn't booked: ${data.message}`);
        setReplacing(null);
        announceSaved(data.kind ? DONE[data.kind] : done);
      } catch {
        setError(COULD_NOT_SAVE);
      }
    });
  }

  return (
    <div className="flex flex-col gap-2 text-sm" data-testid="interviewer-answers">
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {people.map((p) => (
          <li key={p.userId} className="flex flex-col gap-1" data-testid="interviewer-answer">
            <p className="m-0">
              <span className="font-semibold">{p.isMe ? `${p.name} (you)` : p.name}</span>: {p.answer === "confirmed" ? "Confirmed" : p.answer === "declined" ? "Doesn't work" : "Hasn't answered"}
            </p>
            {p.answer === null && (p.isMe || canSchedule) ? (
              <div className="flex flex-wrap gap-2">
                {passed ? null : (
                  <button type="button" className={p.isMe ? primaryButton : secondaryButton} disabled={pending} data-testid={p.isMe ? "answer-confirm" : "behalf-confirm"} onClick={() => run(() => answerRequestAction(interviewId, "confirmed", p.userId), "Saved")}>
                    {p.isMe ? "Confirm" : "Confirm for them"}
                  </button>
                )}
                <button type="button" className={p.isMe ? secondaryButton : textButton} disabled={pending} data-testid={p.isMe ? "answer-decline" : "behalf-decline"} onClick={() => run(() => answerRequestAction(interviewId, "declined", p.userId), "Saved")}>
                  {p.isMe ? "Doesn't work" : "Doesn't work for them"}
                </button>
                {p.replaceable && replaceWith.length > 0 ? (
                  <button type="button" className={textButton} disabled={pending} data-testid="replace-interviewer" onClick={() => setReplacing(replacing === p.userId ? null : p.userId)}>
                    Replace
                  </button>
                ) : null}
              </div>
            ) : null}
            {replacing === p.userId ? (
              <label className="flex flex-col gap-1 text-xs font-semibold text-text-muted">
                Replace {p.name} with
                <select className={inputClass} defaultValue="" disabled={pending} data-testid="replace-with" onChange={(e) => e.target.value && run(() => replaceInterviewerAction(interviewId, p.userId, e.target.value), "Replaced. They've been asked.")}>
                  <option value="" disabled>
                    Choose a person
                  </option>
                  {replaceWith.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </li>
        ))}
      </ul>
      {error ? <ErrorBox>{error}</ErrorBox> : null}
    </div>
  );
}
