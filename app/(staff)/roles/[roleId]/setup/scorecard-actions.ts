"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession, isAccessRefused } from "@/src/access";
import { saveScorecardItems } from "@/src/access/scorecards";
import { errorFields } from "@/src/core/log";
import { fail } from "@/src/core/result";
import { requireStaffSession } from "@/src/identity/session";

export async function saveScorecardItemsAction(roleId: string, text: string) {
  const actor = actorFromSession(await requireStaffSession());
  try {
    const result = await saveScorecardItems(actor, roleId, text);
    if (result.ok) revalidatePath("/roles/[roleId]/setup", "page");
    return result;
  } catch (error) {
    if (isAccessRefused(error)) return fail("forbidden", "You do not have permission to do that.");
    console.error("scorecard items action failed", errorFields(error));
    return fail("save_failed", "Couldn't save. Check your connection and try again.");
  }
}
