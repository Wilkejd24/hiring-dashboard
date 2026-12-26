"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession } from "@/data/access";
import { createTemplate, restoreTemplate, retireTemplate, updateTemplate } from "@/data/access/messages";
import { errorFields } from "@/data/core/log";
import { fail, type ActionResult } from "@/data/core/result";
import { requireStaffSession } from "@/data/identity/session";

/** Server actions for the Templates page (story 5.2, E05-UJ-2). */

const FAILED_MESSAGE = "Couldn't reach the dashboard. Check your connection and try again.";

export type TemplateFields = { name: string; kind: string; subject: string; body: string };
export type TemplateActionResult = ActionResult<{ id: string }>;

async function run(call: (actor: ReturnType<typeof actorFromSession>) => Promise<ActionResult<{ id: string }>>): Promise<TemplateActionResult> {
  const actor = actorFromSession(await requireStaffSession());
  let result: ActionResult<{ id: string }>;
  try {
    result = await call(actor);
  } catch (error) {
    // An unexpected error becomes a form error, so the dialog keeps what was typed (E02-UX-99).
    console.error("template action failed", errorFields(error));
    return fail("save_failed", FAILED_MESSAGE);
  }
  if (!result.ok) return result;
  revalidatePath("/settings/templates");
  return { ok: true, data: { id: result.data.id } };
}

/** E05-REQ-18: New template. */
export async function createTemplateAction(input: TemplateFields): Promise<TemplateActionResult> {
  return run((actor) => createTemplate(actor, input));
}

/** E05-REQ-18: Edit. */
export async function updateTemplateAction(id: string, input: TemplateFields, updatedAt: string): Promise<TemplateActionResult> {
  return run((actor) => updateTemplate(actor, id, input, updatedAt));
}

/** E05-REQ-19: Retire. */
export async function retireTemplateAction(id: string, updatedAt: string): Promise<TemplateActionResult> {
  return run((actor) => retireTemplate(actor, id, updatedAt));
}

/** E05-REQ-19: Restore. */
export async function restoreTemplateAction(id: string, updatedAt: string): Promise<TemplateActionResult> {
  return run((actor) => restoreTemplate(actor, id, updatedAt));
}
