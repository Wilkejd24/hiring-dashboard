import { v7 as uuidv7 } from "uuid";
import * as z from "zod";

/**
 * The setup definition (AD-13): one value per role setup version, validated by
 * this schema on the server and in the stage editor. formatVersion 1: Epic 2
 * owns `stages`; E04 adds `candidateSteps` and `formQuestions` as optional keys
 * (AD-E4-6). Each editor saves only its own keys, merged on the server onto
 * the current version, so one editor never drops the other's.
 *
 * A stage keeps its `id` across versions when renamed or reordered, so each
 * application's `stage_id` can be shown by its newest name (E02-UX-19).
 */

export const MAX_STAGES = 20;
export const MAX_STAGE_NAME = 60;

const stageSchema = z.object({
  id: z.uuid({ error: "Each stage needs an id." }),
  name: z
    .string()
    .trim()
    .min(1, { error: "Give every stage a name." })
    .max(MAX_STAGE_NAME, { error: `Keep stage names under ${MAX_STAGE_NAME + 1} characters.` }),
  /** Story 9.6 (E09-REQ-23): the message template offered after a move to this stage; absent or null means none. Never sent on its own (E09-REQ-25). */
  suggestedTemplateId: z.uuid({ error: "Choose a template." }).nullish(),
});

/** AD-E4-6: limits on the role's own form questions and candidate steps. */
export const MAX_FORM_QUESTIONS = 10;
export const MAX_STEPS = 10;
export const MAX_STEP_QUESTIONS = 40;
export const QUESTION_LABEL_MAX = 200;
export const QUESTION_HELP_MAX = 500;
export const STEP_TITLE_MAX = 80;
export const STEP_INSTRUCTIONS_MAX = 2000;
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

const id = (what: string) => z.uuid({ error: `Each ${what} needs an id.` });
const labelText = z
  .string({ error: "Give every question a label." })
  .trim()
  .min(1, { error: "Give every question a label." })
  .max(QUESTION_LABEL_MAX, { error: `Keep question labels under ${QUESTION_LABEL_MAX + 1} characters.` });
const helpText = z
  .string()
  .trim()
  .max(QUESTION_HELP_MAX, { error: `Keep help text under ${QUESTION_HELP_MAX + 1} characters.` })
  .default("");

/** E04-REQ-24: one short question on the application form. */
const formQuestionSchema = z.strictObject({
  id: id("question"),
  label: labelText,
  help: helpText,
  required: z.boolean().default(false),
});
export type FormQuestion = z.infer<typeof formQuestionSchema>;

/** E04-REQ-23: one questionnaire question, short or long, required or optional. */
const stepQuestionSchema = formQuestionSchema.extend({ long: z.boolean().default(false) });
export type StepQuestion = z.infer<typeof stepQuestionSchema>;

const stepFields = {
  id: id("step"),
  title: z
    .string({ error: "Give every step a title." })
    .trim()
    .min(1, { error: "Give every step a title." })
    .max(STEP_TITLE_MAX, { error: `Keep step titles under ${STEP_TITLE_MAX + 1} characters.` }),
  instructions: z
    .string()
    .trim()
    .max(STEP_INSTRUCTIONS_MAX, { error: `Keep instructions under ${STEP_INSTRUCTIONS_MAX.toLocaleString("en-US")} characters.` })
    .default(""),
  /** E04-REQ-27 (D1): the step is To do as soon as the application is created. */
  openOnApply: z.boolean().default(false),
};

/** E04-REQ-22: one candidate step. A questionnaire carries its questions; the other kinds carry none (an assessments step asks for the fixed five). */
const candidateStepSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    ...stepFields,
    kind: z.literal("questionnaire"),
    questions: z
      .array(stepQuestionSchema)
      .min(1, { error: "A questionnaire needs at least one question." })
      .max(MAX_STEP_QUESTIONS, { error: `A questionnaire can have at most ${MAX_STEP_QUESTIONS} questions.` }),
  }),
  z.strictObject({ ...stepFields, kind: z.literal("intro_video") }),
  z.strictObject({ ...stepFields, kind: z.literal("assessments") }),
]);
export type CandidateStep = z.infer<typeof candidateStepSchema>;

export const formQuestionsSchema = z
  .array(formQuestionSchema)
  .max(MAX_FORM_QUESTIONS, { error: `The form can have at most ${MAX_FORM_QUESTIONS} questions.` });
export const candidateStepsSchema = z.array(candidateStepSchema).max(MAX_STEPS, { error: `A role can have at most ${MAX_STEPS} steps.` });

export const setupDefinitionSchema = z
  .strictObject({
    formatVersion: z.literal(1),
    stages: z
      .array(stageSchema)
      .min(1, { error: "A role needs at least one stage." })
      .max(MAX_STAGES, { error: `A role can have at most ${MAX_STAGES} stages.` }),
    /** AD-E4-6: optional; missing reads as none. */
    formQuestions: formQuestionsSchema.optional(),
    /** AD-E4-6: optional; missing reads as none. */
    candidateSteps: candidateStepsSchema.optional(),
  })
  .superRefine((definition, ctx) => {
    const names = new Set<string>();
    const ids = new Set<string>();
    definition.stages.forEach((stage, index) => {
      const key = stage.name.toLowerCase();
      if (names.has(key)) {
        ctx.addIssue({ code: "custom", path: ["stages", index, "name"], message: `There is already a stage called "${stage.name}".` });
      }
      if (ids.has(stage.id)) {
        ctx.addIssue({ code: "custom", path: ["stages", index, "id"], message: "Each stage needs its own id." });
      }
      names.add(key);
      ids.add(stage.id);
    });
    uniqueStepIds(definition, ctx);
  });

/** AD-E4-6: steps, their questions and the form questions each need their own id. */
export function uniqueStepIds(
  definition: { formQuestions?: FormQuestion[]; candidateSteps?: CandidateStep[] },
  ctx: { addIssue: (issue: { code: "custom"; path: (string | number)[]; message: string }) => void },
): void {
  const own = new Set<string>();
  const claim = (value: string, path: (string | number)[]) => {
    if (own.has(value)) ctx.addIssue({ code: "custom", path, message: "Each step and question needs its own id." });
    own.add(value);
  };
  (definition.formQuestions ?? []).forEach((q, i) => claim(q.id, ["formQuestions", i, "id"]));
  (definition.candidateSteps ?? []).forEach((step, i) => {
    claim(step.id, ["candidateSteps", i, "id"]);
    if (step.kind === "questionnaire") step.questions.forEach((q, j) => claim(q.id, ["candidateSteps", i, "questions", j, "id"]));
  });
}

export type SetupDefinition = z.infer<typeof setupDefinitionSchema>;
export type Stage = SetupDefinition["stages"][number];

/** AD-E4-6: the role's candidate steps in order; a definition without the key has none. */
export function stepsOf(definition: Pick<SetupDefinition, "candidateSteps">): CandidateStep[] {
  return definition.candidateSteps ?? [];
}

/** AD-E4-6: the application form's own questions; a definition without the key has none. */
export function formQuestionsOf(definition: Pick<SetupDefinition, "formQuestions">): FormQuestion[] {
  return definition.formQuestions ?? [];
}

/** The definition with empty optional keys dropped, so "none" is stored one way. */
export function normalizeDefinition(definition: SetupDefinition): SetupDefinition {
  const { formQuestions, candidateSteps, ...rest } = definition;
  return {
    ...rest,
    // A stage with no suggestion has no key, so null and absent compare equal.
    stages: rest.stages.map(({ suggestedTemplateId, ...stage }) => (suggestedTemplateId ? { ...stage, suggestedTemplateId } : stage)),
    ...(formQuestions && formQuestions.length > 0 ? { formQuestions } : {}),
    ...(candidateSteps && candidateSteps.length > 0 ? { candidateSteps } : {}),
  };
}

/** A stable text form: object keys sorted (Postgres jsonb reorders keys). */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

/** AD-E4-6: deep equality of two definitions (empty optional keys equal missing ones). */
export function sameDefinition(a: SetupDefinition, b: SetupDefinition): boolean {
  return canonical(normalizeDefinition(a)) === canonical(normalizeDefinition(b));
}

/** The parent PRD's default stages. Hired, Declined and Withdrew are outcomes, not stages. */
export const DEFAULT_STAGE_NAMES = [
  "Applied",
  "Interview",
  "Committee review",
  "Committee interview",
  "Committee vote",
  "Consistory vote",
] as const;

/** E02-REQ-04: the stages a new role starts with, each with a fresh id. */
export function defaultSetupDefinition(): SetupDefinition {
  return { formatVersion: 1, stages: DEFAULT_STAGE_NAMES.map((name) => ({ id: uuidv7(), name })) };
}

/** True when both definitions list the same stages, names and order. */
export function sameStages(a: SetupDefinition, b: SetupDefinition): boolean {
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

/** A stage as shown: its name, and the version tag when it is not in the current version. */
export type StageLabel = { stageId: string; name: string; versionTag: number | null };

/**
 * AD-13 / E02-UX-19: an application's stage by its name in the role's current
 * version; a stage missing from it shows its own version's name with "vN".
 */
export function stageLabel(
  stageId: string,
  own: { version: number; definition: SetupDefinition },
  current: { definition: SetupDefinition },
): StageLabel {
  const newest = current.definition.stages.find((s) => s.id === stageId);
  if (newest) return { stageId, name: newest.name, versionTag: null };
  const old = own.definition.stages.find((s) => s.id === stageId);
  return { stageId, name: old?.name ?? "Unknown stage", versionTag: own.version };
}

/** "Committee interview v1" for a removed stage; the plain name otherwise. */
export function stageLabelText(label: StageLabel): string {
  return label.versionTag === null ? label.name : `${label.name} v${label.versionTag}`;
}
