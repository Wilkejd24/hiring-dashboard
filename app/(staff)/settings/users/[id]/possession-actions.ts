"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession } from "@/data/access";
import { savePossession } from "@/data/access/possessions";
import { errorFields } from "@/data/core/log";
import { fail, type ActionResult } from "@/data/core/result";
import { requireStaffSession } from "@/data/identity/session";
import { CONNECTION } from "@/components/forms/connection-error";

/** Story 26.3: saves one line of what a staff member has. */
export async function savePossessionAction(personId: string, input: unknown): Promise<ActionResult<null>> {
  const actor = actorFromSession(await requireStaffSession());
  try {
    const result = await savePossession(actor, personId, input);
    if (result.ok) revalidatePath(`/settings/users/${personId}`);
    return result;
  } catch (error) {
    console.error("possession action failed", errorFields(error));
    return fail("save_failed", CONNECTION);
  }
}
