"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession } from "@/data/access";
import { addOffboardingStep, moveOffboardingStep, removeOffboardingStep, updateOffboardingStep } from "@/data/access/offboarding-steps";
import type { StepPart } from "@/data/offboarding/step-kinds";
import { errorFields } from "@/data/core/log";
import { fail, type ActionResult } from "@/data/core/result";
import { requireStaffSession } from "@/data/identity/session";
import { CONNECTION } from "@/components/forms/connection-error";

/** Server actions for Settings → Onboarding → Offboarding (story 26.2). */

export type StepForm = { title: string; details: string; who: string; whoUserId: string; takesBack: string };

const input = (f: StepForm) => ({ ...f, whoUserId: f.whoUserId || null });

async function run(call: (actor: ReturnType<typeof actorFromSession>) => Promise<ActionResult<null>>): Promise<ActionResult<null>> {
  const actor = actorFromSession(await requireStaffSession());
  let result: ActionResult<null>;
  try {
    result = await call(actor);
  } catch (error) {
    console.error("offboarding list action failed", errorFields(error));
    return fail("save_failed", CONNECTION);
  }
  if (result.ok) revalidatePath("/settings/onboarding", "layout");
  return result;
}

export async function addStepAction(part: StepPart, form: StepForm) {
  return run((actor) => addOffboardingStep(actor, part, input(form)));
}

export async function updateStepAction(id: string, form: StepForm) {
  return run((actor) => updateOffboardingStep(actor, id, input(form)));
}

export async function removeStepAction(id: string) {
  return run((actor) => removeOffboardingStep(actor, id));
}

export async function moveStepAction(id: string, direction: "up" | "down") {
  return run((actor) => moveOffboardingStep(actor, id, direction));
}
