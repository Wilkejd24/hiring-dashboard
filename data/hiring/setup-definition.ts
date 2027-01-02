import { v7 as uuidv7 } from "uuid";
import * as z from "zod";
import { MAX_FORM_QUESTIONS, MAX_VIDEOS, MAX_STAGES, MAX_STAGE_NAME, MAX_STEPS, MAX_STEP_QUESTIONS, QUESTION_HELP_MAX, QUESTION_LABEL_MAX, STEP_INSTRUCTIONS_MAX, STEP_TITLE_MAX } from "./setup-text";

export * from "./setup-text";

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

export const stageSchema = z.object({
  id: z.uuid({ error: "Each stage needs an id." }),
  name: z
    .string()
    .trim()
    .min(1, { error: "Give every stage a name." })
    .max(MAX_STAGE_NAME, { error: `Keep stage names under ${MAX_STAGE_NAME + 1} characters.` }),
  /** Story 9.6 (E09-REQ-23): the message template offered after a move to this stage; absent or null means none. Never sent on its own (E09-REQ-25). */
  suggestedTemplateId: z.uuid({ error: "Choose a template." }).nullish(),
});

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

const questionSchema = z.strictObject({
  id: id("question"),
  label: labelText,
  help: helpText,
  required: z.boolean().default(false),
});

/**
 * E04-REQ-24: one question on the application form. Without a `kind` it is
 * answered in words, and is stored as it always was; `videos` asks for up to
 * `maxVideos` links. No defaults here, so a words question gains no key.
 */
const formQuestionSchema = questionSchema
  .extend({
    kind: z.literal("videos").optional(),
    maxVideos: z
      .number()
      .int()
      .min(1, { error: "Ask for at least one video." })
      .max(MAX_VIDEOS, { error: `Ask for at most ${MAX_VIDEOS} videos.` })
      .optional(),
  })
  .refine((q) => q.kind === "videos" || q.maxVideos === undefined, { error: "Only a video question says how many.", path: ["maxVideos"] });
export type FormQuestion = z.infer<typeof formQuestionSchema>;

/** E04-REQ-23: one questionnaire question, short or long, required or optional. */
const stepQuestionSchema = questionSchema.extend({ long: z.boolean().default(false) });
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

/** A stage as shown: its name, and whether the role no longer has it. */
export type StageLabel = { stageId: string; name: string; removed: boolean };

type Version = { version: number; definition: SetupDefinition };

/**
 * AD-5 (amended 2026-12-22): stages belong to the role. A stage in the role's
 * current (highest) version shows by its name there; a removed one by the name
 * it last had. Pass every version of the role.
 */
export function stageLabel(stageId: string, versions: readonly Version[]): StageLabel {
  let current = 0;
  let found: { version: number; name: string } | null = null;
  for (const v of versions) {
    current = Math.max(current, v.version);
    const stage = v.definition.stages.find((s) => s.id === stageId);
    if (stage && (!found || v.version > found.version)) found = { version: v.version, name: stage.name };
  }
  return { stageId, name: found?.name ?? "Unknown stage", removed: found?.version !== current };
}

/** "Committee interview (removed)" for a stage the role no longer has; the plain name otherwise. */
export function stageLabelText(label: StageLabel): string {
  return label.removed ? `${label.name} (removed)` : label.name;
}
