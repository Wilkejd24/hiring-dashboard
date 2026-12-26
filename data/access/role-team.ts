import { fieldErrors } from "@/data/core/errors";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { roleTeamSchema, saveRoleTeamTx, type RoleTeamChange } from "@/data/hiring/role-team";
import { roleIdSchema } from "@/data/hiring/roles";
import { can } from "@/data/identity/permissions";
import { withAccess, type Actor } from "./index";
import { hiringResult, permissionFirst, ROLE_NOT_FOUND } from "./roles";

/**
 * Changing a role's hiring lead, team and limit (Epic 16 story 2). Needs
 * `role.manage`; refused for a limited role the user is not on (./role-limit).
 * Reading is part of `getRole`. Audit details hold ids and the flag only.
 */

/** Event `role.team_changed`; saving the same values records nothing. */
export async function saveRoleTeam(actor: Actor | null, roleId: string, input: unknown): Promise<ActionResult<{ changed: boolean }>> {
  const refused = await permissionFirst<{ changed: boolean }>(actor, "role.manage", "role.team_changed", { type: "role", id: roleId });
  if (refused) return refused;
  const parsed = roleTeamSchema.safeParse(input);
  if (!parsed.success) return fail("invalid_input", "Check the highlighted fields.", fieldErrors(parsed.error));
  if (!roleIdSchema.safeParse(roleId).success) return fail("not_found", ROLE_NOT_FOUND);
  try {
    let same = false;
    const done = await withAccess<RoleTeamChange | null>(
      actor,
      {
        permission: "role.manage",
        action: "role.team_changed",
        record: { type: "role", id: roleId },
        details: (r) => ({ hiringLeadId: r.leadId, teamUserIds: r.memberIds, limited: r.limited }),
      },
      async (tx, a) => {
        const change = await saveRoleTeamTx(tx, roleId, parsed.data, (t) => !t.limited || can(a, "role.view_all") || t.leadId === a.userId || t.memberIds.includes(a.userId));
        if (change && !change.changed) {
          same = true;
          return null;
        }
        return change;
      },
    );
    if (done) return ok({ changed: true });
    return same ? ok({ changed: false }) : fail("not_found", ROLE_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}
