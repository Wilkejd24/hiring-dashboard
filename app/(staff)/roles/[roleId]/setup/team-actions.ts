"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession } from "@/src/access";
import { saveRoleTeam } from "@/src/access/role-team";
import type { ActionResult } from "@/src/core/result";
import { errorFields } from "@/src/core/log";
import { fail } from "@/src/core/result";
import { requireStaffSession } from "@/src/identity/session";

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
