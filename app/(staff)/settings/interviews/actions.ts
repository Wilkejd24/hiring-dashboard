"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession, isAccessRefused } from "@/src/access";
import { deleteInterviewTemplate, saveInterviewTemplate } from "@/src/access/interview-templates";
import { errorFields } from "@/src/core/log";
import { fail, type ActionResult } from "@/src/core/result";
import { requireStaffSession } from "@/src/identity/session";

/** Server actions for Settings > Interviews (Epic 16 story 6). */

async function run<T>(call: (actor: ReturnType<typeof actorFromSession>) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  const actor = actorFromSession(await requireStaffSession());
  try {
    const result = await call(actor);
    if (result.ok) revalidatePath("/settings/interviews");
    return result;
  } catch (error) {
    if (isAccessRefused(error)) return fail("forbidden", "You do not have permission to do that.");
    console.error("interview template action failed", errorFields(error));
    return fail("save_failed", "Couldn't save. Check your connection and try again.");
  }
}

export async function saveInterviewTemplateAction(id: string | null, input: unknown) {
  return run((actor) => saveInterviewTemplate(actor, id, input));
}

export async function deleteInterviewTemplateAction(id: string) {
  return run((actor) => deleteInterviewTemplate(actor, id));
}
