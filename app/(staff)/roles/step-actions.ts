"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession } from "@/src/access";
import { reopenStep, saveSteps, sendStep } from "@/src/access/steps";
import { errorFields } from "@/src/core/log";
import { fail, type ActionResult } from "@/src/core/result";
import { formQuestionsOf, stepsOf, type CandidateStep, type FormQuestion } from "@/src/hiring/setup-definition";
import { requireStaffSession } from "@/src/identity/session";

/** Server actions for candidate steps (story 4.3): the Setup tab's Steps editor and the profile's Steps card. */

// A server-side failure (the database, not the connection): the request did reach us.
const FAILED_MESSAGE = "Couldn't save just now. Try again in a moment.";

async function actor() {
  return actorFromSession(await requireStaffSession());
}

/** An unexpected error becomes a form error, so the editor keeps what was typed (E02-UX-99). */
async function guarded<T>(call: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    return await call();
  } catch (error) {
    console.error("step action failed", errorFields(error));
    return fail("save_failed", FAILED_MESSAGE);
  }
}

export type StepsSaveResult = ActionResult<{ version: number; changed: boolean; formQuestions: FormQuestion[]; candidateSteps: CandidateStep[] }>;

/** E04-REQ-22..24, 26: Save steps. */
export async function saveStepsAction(roleId: string, input: unknown): Promise<StepsSaveResult> {
  const who = await actor();
  const result = await guarded(() => saveSteps(who, roleId, input));
  if (!result.ok) return result;
  revalidatePath("/", "layout");
  // The steps as saved (trimmed, defaults filled), so the editor shows what is stored.
  const { definition } = result.data;
  return {
    ok: true,
    data: { version: result.data.version.version, changed: result.data.changed, formQuestions: formQuestionsOf(definition), candidateSteps: stepsOf(definition) },
  };
}

export type StepSendResult = ActionResult<null>;

/** E04-REQ-28, 32: Send (or Send again) and Ask again on the profile. */
export async function stepAction(kind: "send" | "ask_again", applicationId: string, stepId: string): Promise<StepSendResult> {
  const who = await actor();
  const result = await guarded(() => (kind === "send" ? sendStep(who, applicationId, stepId) : reopenStep(who, applicationId, stepId)));
  if (!result.ok) return result;
  revalidatePath("/", "layout");
  return { ok: true, data: null };
}
