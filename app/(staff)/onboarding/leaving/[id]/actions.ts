"use server";

// Stories 26.4 to 26.8: what is done on someone's offboarding. The access layer checks who, and for which one.

import { revalidatePath } from "next/cache";
import type { StepForm } from "@/components/onboarding/step-dialog";
import { actorFromSession } from "@/data/access";
import * as change from "@/data/access/offboarding-change";
import type { ActionResult } from "@/data/core/result";
import { requireStaffSession } from "@/data/identity/session";
import type { StepPart } from "@/data/offboarding/step-kinds";

async function act(work: (actor: ReturnType<typeof actorFromSession>) => Promise<ActionResult<null>>): Promise<ActionResult<null>> {
  const result = await work(actorFromSession(await requireStaffSession()));
  // The page, the list it is on, and the numbers in the menu.
  revalidatePath("/", "layout");
  return result;
}

const input = (f: StepForm) => ({ ...f, whoUserId: f.whoUserId || null });

export async function tickAction(runId: string, taskId: string, done: boolean) {
  return act((a) => change.setOffboardingTick(a, runId, taskId, done === true));
}

export async function skipAction(runId: string, taskId: string, skipped: boolean) {
  return act((a) => change.setOffboardingSkip(a, runId, taskId, skipped === true));
}

export async function hadNoneAction(runId: string, taskId: string) {
  return act((a) => change.offboardingHadNone(a, runId, taskId));
}

export async function addTaskAction(runId: string, part: StepPart, form: StepForm) {
  return act((a) => change.addOffboardingTask(a, runId, part, input(form)));
}

export async function editTaskAction(runId: string, taskId: string, form: StepForm) {
  return act((a) => change.editOffboardingTask(a, runId, taskId, input(form)));
}

export async function lastDayAction(runId: string, day: string) {
  return act((a) => change.setOffboardingLastDay(a, runId, day));
}

export async function runnerAction(runId: string, userId: string) {
  return act((a) => change.setOffboardingRunner(a, runId, userId));
}

export async function emailToAction(runId: string, userId: string | null) {
  return act((a) => change.setOffboardingEmailTo(a, runId, userId));
}

export async function endAction(runId: string) {
  return act((a) => change.endOffboarding(a, runId));
}

export async function showStepsAction(runId: string) {
  return act((a) => change.showOffboardingSteps(a, runId));
}
