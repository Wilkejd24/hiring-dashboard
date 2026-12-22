/** Step kinds and answer limits for browser components: no library imports (the definition's schema is in `./setup-definition`). */

/** AD-E4-6: answer lengths (a short answer, and a questionnaire's long answer). */
export const SHORT_ANSWER_MAX = 2000;

export const LONG_ANSWER_MAX = 10_000;

/** E04-REQ-22: the kinds of candidate step a role can have. */
export const stepKinds = ["questionnaire", "intro_video", "assessments"] as const;

export type StepKind = (typeof stepKinds)[number];

const STEP_KIND_LABELS: Record<StepKind, string> = {
  questionnaire: "Questionnaire",
  intro_video: "Intro video",
  assessments: "Assessments",
};

export function stepKindLabel(kind: StepKind): string {
  return STEP_KIND_LABELS[kind];
}
