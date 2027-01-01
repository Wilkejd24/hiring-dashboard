/** The read-only list of candidate steps or form questions, for interviewers and Filled roles. */
import type { CandidateStep, FormQuestion } from "@/data/hiring/setup-definition";
import { DEFAULT_VIDEOS, stepKindLabel } from "@/data/hiring/setup-text";

export function StepsReadonly({ part, savedSteps, savedQuestions }: { part: "steps" | "questions"; savedSteps: CandidateStep[]; savedQuestions: FormQuestion[] }) {
  return (
    <div data-testid="steps-editor">
      {part === "steps" ? (
        <>
      {savedSteps.length === 0 ? (
        <p className="text-sm text-text-muted">No steps.</p>
      ) : (
        <ol className="mt-2 flex list-decimal flex-col gap-1 pl-5 text-base" data-testid="steps-readonly">
          {savedSteps.map((s) => (
            <li key={s.id}>
              <b>{s.title}</b> <span className="text-sm text-text-muted">· {stepKindLabel(s.kind)}</span>
              {s.kind === "questionnaire" ? <span className="text-sm text-text-muted"> · {s.questions.length} questions</span> : null}
              {s.openOnApply ? <span className="text-sm text-text-muted"> · opens on apply</span> : null}
            </li>
          ))}
        </ol>
      )}
        </>
      ) : (
        <>
      <h4 className="m-0">Questions on the application form</h4>
      {savedQuestions.length === 0 ? (
        <p className="mt-2 text-sm text-text-muted">None.</p>
      ) : (
        <ol className="mt-2 flex list-decimal flex-col gap-1 pl-5 text-base">
          {savedQuestions.map((q) => (
            <li key={q.id}>
              {q.label}
              {q.kind === "videos" ? <span className="text-sm text-text-muted"> · video links, up to {q.maxVideos ?? DEFAULT_VIDEOS}</span> : null}
              {q.required ? <span className="text-sm text-text-muted"> · required</span> : null}
            </li>
          ))}
        </ol>
      )}
        </>
      )}
    </div>
  );
}
