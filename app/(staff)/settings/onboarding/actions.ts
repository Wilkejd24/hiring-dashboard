"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession } from "@/data/access";
import {
  addOnboardingTask,
  createOnboardingTemplate,
  moveOnboardingTask,
  removeOnboardingTask,
  renameOnboardingTemplate,
  restoreOnboardingTemplate,
  retireOnboardingTemplate,
  updateOnboardingTask,
} from "@/data/access/onboarding-templates";
import { discardCompanyFile } from "@/data/access/onboarding-company-files";
import { saveGoodToKnow } from "@/data/access/good-to-know";
import { errorFields } from "@/data/core/log";
import { fail, type ActionResult } from "@/data/core/result";
import type { TemplateTaskFormInput } from "@/data/hiring/onboarding-template-model";
import { requireStaffSession } from "@/data/identity/session";

/** Server actions for Settings → Onboarding (Epic 8, story 8.3). Each goes through the data access layer. */

const FAILED_MESSAGE = "Couldn't reach the dashboard. Check your connection and try again.";

async function run<T>(call: (actor: ReturnType<typeof actorFromSession>) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  const actor = actorFromSession(await requireStaffSession());
  let result: ActionResult<T>;
  try {
    result = await call(actor);
  } catch (error) {
    // An unexpected error becomes a form error, so the dialog keeps what was typed (E02-UX-99).
    console.error("onboarding template action failed", errorFields(error));
    return fail("save_failed", FAILED_MESSAGE);
  }
  if (result.ok) revalidatePath("/settings/onboarding", "layout");
  return result;
}

export async function createTemplateAction(name: string, copyFromId: string | null) {
  return run((actor) => createOnboardingTemplate(actor, { name, copyFromId }));
}

export async function renameTemplateAction(id: string, name: string, updatedAt: string) {
  return run((actor) => renameOnboardingTemplate(actor, id, name, updatedAt));
}

export async function retireTemplateAction(id: string, updatedAt: string) {
  return run((actor) => retireOnboardingTemplate(actor, id, updatedAt));
}

export async function restoreTemplateAction(id: string, updatedAt: string) {
  return run((actor) => restoreOnboardingTemplate(actor, id, updatedAt));
}

export async function addTaskAction(templateId: string, input: TemplateTaskFormInput) {
  return run((actor) => addOnboardingTask(actor, templateId, input));
}

export async function updateTaskAction(taskId: string, input: TemplateTaskFormInput, updatedAt: string) {
  return run((actor) => updateOnboardingTask(actor, taskId, input, updatedAt));
}

/** A file uploaded in the task dialog that was not attached in the end. */
export async function discardCompanyFileAction(fileId: string) {
  return run((actor) => discardCompanyFile(actor, fileId));
}

export async function removeTaskAction(taskId: string) {
  return run((actor) => removeOnboardingTask(actor, taskId));
}

export async function moveTaskAction(taskId: string, direction: "up" | "down") {
  return run((actor) => moveOnboardingTask(actor, taskId, direction));
}

export async function saveGoodToKnowAction(items: { question: string; answer: string }[], updatedAt: string | null) {
  return run((actor) => saveGoodToKnow(actor, { items, updatedAt }));
}
