// Creates, edits, moves and deletes roles.

import { fail, ok, type ActionResult } from "@/data/core/result";
import { changeRoleStatusTx, type RoleStatusChange } from "@/data/hiring/role-status";
import {
  createRoleTx,
  roleIdSchema,
  type RoleDetail,
  type RoleSummary,
} from "@/data/hiring/roles";
import { deleteDraftRoleTx } from "@/data/hiring/role-delete";
import { roleDetailsSchema, rolePublicSchema, roleStatusChangeSchema } from "@/data/hiring/role-input";
import { updateRolePublicTx, updateRoleTx } from "@/data/hiring/role-edit";
import { scheduleRolePosts } from "./role-posts";
import { withAccess, type Actor, type UserActor } from "./index";
import { permissionFirst, invalid, hiringResult, ROLE_NOT_FOUND } from "./role-results";

/** E02-REQ-01, 02, 04: creates a Draft role with the default stages. Event `role.created`. */
export async function createRole(actor: Actor | null, input: unknown): Promise<ActionResult<RoleDetail>> {
  const refused = await permissionFirst<RoleDetail>(actor, "role.manage", "role.created", { type: "role" });
  if (refused) return refused;
  const parsed = roleDetailsSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  try {
    const role = await withAccess<RoleDetail>(
      actor,
      {
        permission: "role.manage",
        action: "role.created",
        record: { type: "role", id: (r) => r.id },
        details: (r) => ({
          status: r.status,
          worksWithMinors: r.worksWithMinors,
          setupVersionId: r.currentVersion.id,
          setupVersion: r.currentVersion.version,
          stageCount: r.currentVersion.definition.stages.length,
        }),
      },
      (tx, a) => createRoleTx(tx, a.userId, parsed.data),
    );
    return ok(role);
  } catch (error) {
    return hiringResult(error);
  }
}

/**
 * Role details: title and flags, except on Filled roles. No new setup version.
 * Event `role.updated` with the changed field names. Saving the same values
 * returns the role with no event.
 */
export async function updateRole(actor: Actor | null, roleId: string, input: unknown): Promise<ActionResult<RoleSummary>> {
  const refused = await permissionFirst<RoleSummary>(actor, "role.manage", "role.updated", { type: "role", id: roleId });
  if (refused) return refused;
  const parsed = roleDetailsSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  if (!roleIdSchema.safeParse(roleId).success) return fail("not_found", ROLE_NOT_FOUND);
  try {
    let unchanged: RoleSummary | null = null;
    const result = await withAccess<{ role: RoleSummary; fields: string[] } | null>(
      actor,
      { permission: "role.manage", action: "role.updated", record: { type: "role", id: roleId }, details: (r) => ({ fields: r.fields }) },
      async (tx) => {
        const change = await updateRoleTx(tx, roleId, parsed.data);
        if (!change) return null;
        if (!change.changed) {
          unchanged = change.role;
          return null;
        }
        return { role: change.role, fields: change.fields };
      },
    );
    if (result) {
      // The AI-written posting kit follows the job page, after this response.
      scheduleRolePosts(actor as UserActor, roleId, true);
      return ok(result.role);
    }
    return unchanged ? ok(unchanged) : fail("not_found", ROLE_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}

/**
 * E04-REQ-01: the role's public description and "Take applications online"
 * (Setup tab, "Online applications"), except on Filled roles. Needs
 * `role.manage`: an interviewer is refused and the refusal recorded
 * (E04-REQ-39). Event `role.updated` with the changed field names only,
 * never the description. Saving the same values records nothing.
 */
export async function updateRolePublic(actor: Actor | null, roleId: string, input: unknown): Promise<ActionResult<RoleSummary>> {
  const refused = await permissionFirst<RoleSummary>(actor, "role.manage", "role.updated", { type: "role", id: roleId });
  if (refused) return refused;
  const parsed = rolePublicSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  if (!roleIdSchema.safeParse(roleId).success) return fail("not_found", ROLE_NOT_FOUND);
  try {
    let unchanged: RoleSummary | null = null;
    const result = await withAccess<{ role: RoleSummary; fields: string[] } | null>(
      actor,
      {
        permission: "role.manage",
        action: "role.updated",
        record: { type: "role", id: roleId },
        details: (r) => ({ fields: r.fields, takesApplications: r.role.takesApplications }),
      },
      async (tx) => {
        const change = await updateRolePublicTx(tx, roleId, parsed.data);
        if (!change) return null;
        if (!change.changed) {
          unchanged = change.role;
          return null;
        }
        return { role: change.role, fields: change.fields };
      },
    );
    if (result) {
      // The AI-written posting kit follows the job page, after this response.
      scheduleRolePosts(actor as UserActor, roleId, true);
      return ok(result.role);
    }
    return unchanged ? ok(unchanged) : fail("not_found", ROLE_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}

/**
 * E02-REQ-03, 06, 41, 46, 49: moves the role along the status diagram; Filled
 * and Closed need the emailed-attachment count and, with open applications, the
 * one reason they are declined with. Event `role.status_changed` with, at
 * close-out, `declinedCount` and `declinedApplicationIds` (never the reason).
 */
export async function changeRoleStatus(actor: Actor | null, roleId: string, input: unknown): Promise<ActionResult<RoleStatusChange>> {
  const refused = await permissionFirst<RoleStatusChange>(actor, "role.manage", "role.status_changed", { type: "role", id: roleId });
  if (refused) return refused;
  const parsed = roleStatusChangeSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  if (!roleIdSchema.safeParse(roleId).success) return fail("not_found", ROLE_NOT_FOUND);
  try {
    const result = await withAccess<RoleStatusChange | null>(
      actor,
      {
        permission: "role.manage",
        action: "role.status_changed",
        record: { type: "role", id: roleId },
        details: (r) => ({
          from: r.from,
          to: r.to,
          ...(r.role.attachmentCount === null ? {} : { attachmentCount: r.role.attachmentCount }),
          ...(r.role.closeOutDeclinedCount === null
            ? {}
            : { declinedCount: r.role.closeOutDeclinedCount, declinedApplicationIds: r.declinedApplicationIds }),
        }),
      },
      (tx, a) =>
        changeRoleStatusTx(tx, roleId, parsed.data.to, {
          attachmentCount: parsed.data.attachmentCount,
          declineReason: parsed.data.declineReason,
          actorUserId: a.userId,
        }),
    );
    if (result?.to === "open") scheduleRolePosts(actor as UserActor, roleId, false);
    return result ? ok(result) : fail("not_found", ROLE_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}

/**
 * Deletes a Draft role (never one with candidates or under a legal hold).
 * Needs `role.manage`; refused for a limited role the user is not on. Event
 * `role.deleted` with the role id and status only; earlier events stay.
 */
export async function deleteDraftRole(actor: Actor | null, roleId: string): Promise<ActionResult<null>> {
  const refused = await permissionFirst<null>(actor, "role.manage", "role.deleted", { type: "role", id: roleId });
  if (refused) return refused;
  if (!roleIdSchema.safeParse(roleId).success) return fail("not_found", ROLE_NOT_FOUND);
  try {
    const result = await withAccess<{ status: "draft" } | null>(
      actor,
      { permission: "role.manage", action: "role.deleted", record: { type: "role", id: roleId }, details: (r) => ({ status: r.status }) },
      (tx) => deleteDraftRoleTx(tx, roleId),
    );
    return result ? ok(null) : fail("not_found", ROLE_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}
