"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession } from "@/data/access";
import { saveRoleTeam } from "@/data/access/role-team";
import type { ActionResult } from "@/data/core/result";
import { errorFields } from "@/data/core/log";
import { fail } from "@/data/core/result";
import { requireStaffSession } from "@/data/identity/session";

export async function saveRoleTeamAction(_previous: ActionResult<{ changed: boolean }> | null, formData: FormData): Promise<ActionResult<{ changed: boolean }>> {
  const actor = actorFromSession(await requireStaffSession());
  let result: ActionResult<{ changed: boolean }>;
  try {
    result = await saveRoleTeam(actor, String(formData.get("roleId") ?? ""), {
      leadId: formData.get("leadId"),
      memberIds: formData.getAll("memberIds"),
      limited: formData.get("limited") === "on",
    });
  } catch (error) {
    console.error("role_team.save_failed", errorFields(error));
    return fail("failed", "Couldn't save just now. Try again in a moment.");
  }
  if (result.ok) revalidatePath("/", "layout");
  return result;
}
