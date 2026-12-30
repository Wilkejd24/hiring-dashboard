"use server";

// Story 26.4: starting an offboarding, from a person's page or from the module's first page.

import { revalidatePath } from "next/cache";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { startOffboarding } from "@/data/access/offboarding";
import { getStartChoices, type StartChoices } from "@/data/access/offboarding-start";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { requireStaffSession } from "@/data/identity/session";
import type { StartInput } from "@/data/offboarding/run-input";

export async function startChoicesAction(): Promise<ActionResult<StartChoices>> {
  const actor = actorFromSession(await requireStaffSession());
  try {
    return ok(await getStartChoices(actor));
  } catch (error) {
    if (isAccessRefused(error)) return fail("forbidden", error.message);
    throw error;
  }
}

export async function startAction(input: StartInput) {
  const result = await startOffboarding(actorFromSession(await requireStaffSession()), input);
  if (result.ok) revalidatePath("/", "layout");
  return result;
}
