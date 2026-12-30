"use server";

// Story 26.10: the actions of "What we gave" and of unticking a step that gives something.

import { revalidatePath } from "next/cache";
import { actorFromSession, type Actor } from "@/data/access";
import { addGiven, removeGiven, tieAccount, untickOnboardingTask } from "@/data/access/onboarding-given";
import { errorFields } from "@/data/core/log";
import { fail, type ActionResult } from "@/data/core/result";
import { requireStaffSession } from "@/data/identity/session";

async function run(call: (who: Actor) => Promise<ActionResult<null>>): Promise<ActionResult<null>> {
  const who = actorFromSession(await requireStaffSession());
  try {
    const result = await call(who);
    if (result.ok) revalidatePath("/", "layout");
    return result;
  } catch (error) {
    console.error("onboarding.given_failed", errorFields(error));
    return fail("save_failed", "Couldn't save. Try again.");
  }
}

export async function tieAccountAction(applicationId: string, userId: string | null): Promise<ActionResult<null>> {
  return run((who) => tieAccount(who, applicationId, userId));
}

export async function addGivenAction(applicationId: string, input: { label: string; note: string }): Promise<ActionResult<null>> {
  return run((who) => addGiven(who, applicationId, input));
}

export async function removeGivenAction(applicationId: string, lineId: string): Promise<ActionResult<null>> {
  return run((who) => removeGiven(who, applicationId, lineId));
}

export async function untickTaskAction(taskId: string): Promise<ActionResult<null>> {
  return run((who) => untickOnboardingTask(who, taskId));
}
