import type { FormAnswer, StepView } from "@/data/access/candidates";
import { Answers } from "@/components/candidate/answers";
import { Card } from "@/components/display/card";
import { AddedBy, StepFile } from "../../steps-card";

/**
 * E07-REQ-22, 23: what the applicant wrote. The application form's answers
 * and, on the Overview, each questionnaire step's current answers.
 */
export function AnswersCard({
  formAnswers,
  steps,
  testId,
}: {
  formAnswers: FormAnswer[] | null;
  /** Pass the steps to include questionnaire answers (Overview); omit for the form's own answers (Application). */
  steps?: StepView[];
  testId: string;
}) {
  const questionnaires = (steps ?? [])
    .filter((v) => v.step.kind === "questionnaire")
    .map((v) => ({ v, live: v.submissions.find((s) => s.supersededAt === null) ?? null }))
    .filter((q) => q.live && (q.live.answers.length > 0 || q.live.file));
  const hasForm = Boolean(formAnswers && formAnswers.length > 0);
  if (!hasForm && questionnaires.length === 0) return null;
  return (
    <Card title={steps ? "Answers" : "Application form answers"} data-testid={testId}>
      {hasForm ? (
        <div data-testid="form-answers">
          {steps ? <p className="mt-2 text-sm font-semibold">On the application form</p> : null}
          <Answers answers={formAnswers!} testId="form-answer-list" />
        </div>
      ) : null}
      {questionnaires.map(({ v, live }) => (
        <div key={v.step.id} className="mt-3 border-t border-alabaster pt-3" data-testid="questionnaire-answers">
          <p className="text-sm font-semibold">{v.step.title}</p>
          <Answers answers={live!.answers} testId="questionnaire-answer-list" />
          <StepFile file={live!.file} />
          <AddedBy s={live!} />
        </div>
      ))}
    </Card>
  );
}
