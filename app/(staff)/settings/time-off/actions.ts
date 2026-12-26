"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession } from "@/data/access";
import { saveTimeOffSetup } from "@/data/access/time-off-setup";
import { errorFields } from "@/data/core/log";
import { fail } from "@/data/core/result";
import { requireStaffSession } from "@/data/identity/session";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

/** Settings → Time off (story 24.1). */
export async function saveTimeOffSetupAction(input: { approverId: string }) {
  const actor = actorFromSession(await requireStaffSession());
  try {
    const result = await saveTimeOffSetup(actor, input);
    if (result.ok) revalidatePath("/", "layout");
    return result;
  } catch (error) {
    console.error("time off setup failed", errorFields(error));
    return fail<{ saved: true }>("save_failed", COULD_NOT_SAVE);
  }
}
