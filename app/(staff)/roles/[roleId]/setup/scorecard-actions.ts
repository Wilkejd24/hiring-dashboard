"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { saveScorecardItems } from "@/data/access/scorecards";
import { errorFields } from "@/data/core/log";
import { fail } from "@/data/core/result";
import { requireStaffSession } from "@/data/identity/session";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

export async function saveScorecardItemsAction(roleId: string, text: string) {
  const actor = actorFromSession(await requireStaffSession());
  try {
    const result = await saveScorecardItems(actor, roleId, text);
    if (result.ok) revalidatePath("/roles/[roleId]/setup", "page");
    return result;
  } catch (error) {
    if (isAccessRefused(error)) return fail("forbidden", "You do not have permission to do that.");
    console.error("scorecard items action failed", errorFields(error));
    return fail("save_failed", COULD_NOT_SAVE);
  }
}
