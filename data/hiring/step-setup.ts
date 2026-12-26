// Saves a role's candidate steps and form questions.

import * as z from "zod";
import type { Tx } from "@/data/platform/db";
import { saveSetupTx, type SetupSave } from "./role-setup";
import {
  candidateStepsSchema,
  formQuestionsOf,
  formQuestionsSchema,
  stepsOf,
  uniqueStepIds,
} from "./setup-definition";

/** E04-REQ-22..24: what the Steps editor posts. */
export const stepsInputSchema = z
  .strictObject({
    formQuestions: formQuestionsSchema.default([]),
    candidateSteps: candidateStepsSchema.default([]),
    /** The setup version the editor loaded: a save is refused (`stale_setup`) once another save made a newer one. */
    version: z.number().int().min(1).optional(),
  })
  .superRefine((input, ctx) => uniqueStepIds(input, ctx));
export type StepsInput = z.infer<typeof stepsInputSchema>;

export type StepsSave = SetupSave & { stepCount: number; formQuestionCount: number };

/**
 * E04-REQ-22..24, 26 (AD-E4-6): saves the role's candidate steps and form
 * questions onto the current definition (stages untouched). Draft edits
 * version 1; past Draft a change makes the next version. Null when unknown.
 */
export async function saveStepsTx(tx: Tx, roleId: string, actorUserId: string, input: StepsInput): Promise<StepsSave | null> {
  const save = await saveSetupTx(tx, roleId, actorUserId, (current) => ({
    ...current,
    formQuestions: input.formQuestions,
    candidateSteps: input.candidateSteps,
  }), { expectedVersion: input.version });
  if (!save) return null;
  return { ...save, stepCount: stepsOf(save.definition).length, formQuestionCount: formQuestionsOf(save.definition).length };
}
