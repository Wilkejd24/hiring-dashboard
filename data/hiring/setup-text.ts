/** The setup definition's limits, step kinds and list helpers for browser components: no library imports (the schema is in `./setup-definition`). */

import type { SetupDefinition } from "./setup-definition";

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

export const MAX_STAGES = 20;
export const MAX_STAGE_NAME = 60;

/** AD-E4-6: limits on the role's own form questions and candidate steps. */
export const MAX_FORM_QUESTIONS = 10;
export const MAX_STEPS = 10;
export const MAX_STEP_QUESTIONS = 40;
export const QUESTION_LABEL_MAX = 200;
export const QUESTION_HELP_MAX = 500;
export const STEP_TITLE_MAX = 80;
export const STEP_INSTRUCTIONS_MAX = 2000;

/** A form question that asks for video links: how many it may allow, where it starts, and its first words. */
export const MAX_VIDEOS = 5;
export const DEFAULT_VIDEOS = 3;
export const VIDEOS_LABEL = "Links to videos of you";
export const VIDEO_ROW_NOTE_MAX = 200;
/** True when both definitions list the same stages, names and order. */
export function sameStages(a: Pick<SetupDefinition, "stages">, b: Pick<SetupDefinition, "stages">): boolean {
  return (
    a.stages.length === b.stages.length &&
    a.stages.every((s, i) => s.id === b.stages[i].id && s.name === b.stages[i].name && (s.suggestedTemplateId ?? null) === (b.stages[i].suggestedTemplateId ?? null))
  );
}

/**
 * Moves the item at `from` to position `to` (the stage editor's ↑/↓ and drag).
 * Always returns a new array; an out-of-range or equal index returns a copy.
 */
export function moveStage<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list];
  const inRange = (i: number) => Number.isInteger(i) && i >= 0 && i < list.length;
  if (from === to || !inRange(from) || !inRange(to)) return next;
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}
