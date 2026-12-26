"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession } from "@/data/access";
import { resetAutomaticEmail, saveAutomaticEmail } from "@/data/access/automatic-emails";
import { errorFields } from "@/data/core/log";
import { fail, type ActionResult } from "@/data/core/result";
import { requireStaffSession } from "@/data/identity/session";

/** Server actions for the Automatic emails section of Settings → Message templates. */

const FAILED_MESSAGE = "Couldn't reach the dashboard. Check your connection and try again.";

export type AutomaticSaveResult = ActionResult<{ updatedAt: string; warnings: string[] }>;
export type AutomaticResetResult = ActionResult<{ key: string }>;

export async function saveAutomaticEmailAction(key: string, input: { subject: string; body: string }): Promise<AutomaticSaveResult> {
  const actor = actorFromSession(await requireStaffSession());
  try {
    const result = await saveAutomaticEmail(actor, key, input);
    if (!result.ok) return result;
    revalidatePath("/settings/templates");
    return { ok: true, data: { updatedAt: result.data.item.updatedAt ?? "", warnings: result.data.warnings } };
  } catch (error) {
    console.error("automatic email save failed", errorFields(error));
    return fail("save_failed", FAILED_MESSAGE);
  }
}

export async function resetAutomaticEmailAction(key: string): Promise<AutomaticResetResult> {
  const actor = actorFromSession(await requireStaffSession());
  try {
    const result = await resetAutomaticEmail(actor, key);
    if (!result.ok) return result;
    revalidatePath("/settings/templates");
    return { ok: true, data: { key } };
  } catch (error) {
    console.error("automatic email reset failed", errorFields(error));
    return fail("save_failed", FAILED_MESSAGE);
  }
}
