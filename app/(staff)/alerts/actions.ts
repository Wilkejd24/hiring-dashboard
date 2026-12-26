"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession } from "@/data/access";
import { setAllAlerts, setMentionEmails, setRoleAlerts } from "@/data/access/applicant-alerts";
import { errorFields } from "@/data/core/log";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { requireStaffSession } from "@/data/identity/session";

export async function saveAlertsAction(_previous: ActionResult<{ saved: true }> | null, formData: FormData): Promise<ActionResult<{ saved: true }>> {
  const actor = actorFromSession(await requireStaffSession());
  try {
    const all = await setAllAlerts(actor, formData.get("enabled") === "on");
    if (!all.ok) return all;
    const mentions = await setMentionEmails(actor, formData.get("mentions") === "on");
    if (!mentions.ok) return mentions;
    const chosen = new Set(formData.getAll("on").map(String));
    for (const roleId of formData.getAll("memberRole").map(String)) {
      const one = await setRoleAlerts(actor, roleId, chosen.has(roleId));
      if (!one.ok) return one;
    }
  } catch (error) {
    console.error("alerts.save_failed", errorFields(error));
    return fail("failed", "Couldn't save just now. Try again in a moment.");
  }
  revalidatePath("/alerts");
  return ok({ saved: true });
}
