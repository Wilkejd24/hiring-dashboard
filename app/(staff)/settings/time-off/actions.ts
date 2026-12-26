"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession } from "@/src/access";
import { saveTimeOffSetup } from "@/src/access/time-off-setup";
import { errorFields } from "@/src/core/log";
import { fail } from "@/src/core/result";
import { requireStaffSession } from "@/src/identity/session";

/** Settings → Time off (story 24.1). */
export async function saveTimeOffSetupAction(input: { approverId: string; backupId: string }) {
  const actor = actorFromSession(await requireStaffSession());
  try {
    const result = await saveTimeOffSetup(actor, input);
    if (result.ok) revalidatePath("/", "layout");
    return result;
  } catch (error) {
    console.error("time off setup failed", errorFields(error));
    return fail<{ saved: true }>("save_failed", "Couldn't save. Check your connection and try again.");
  }
}
