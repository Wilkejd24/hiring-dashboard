// Deletes a draft role that has no candidates.

import { and, eq, inArray, isNull } from "drizzle-orm";
import type { Tx } from "@/data/platform/db";
import { HiringInputError } from "./errors";
import * as schema from "./schema";
import { lockRole } from "./roles";

export const DELETE_NOT_DRAFT_MESSAGE = "Only a draft can be deleted. This role is no longer a draft, so close it instead.";
export const DELETE_HAS_CANDIDATES_MESSAGE =
  "This draft has candidates, so it can't be deleted. Remove them first, or open the role and then close it.";
export const DELETE_ON_HOLD_MESSAGE = "This role is under a legal hold, so it can't be deleted.";

/**
 * Deletes a Draft role and the rows that belong to it alone: setup versions,
 * hiring team, job board marks, share links and released role holds. Refuses
 * any other status, an active legal hold, and any application at all: this
 * never deletes applicant data. The role row is locked first, so a role that
 * opened a moment earlier is refused, and a candidate or hold being added at
 * the same time either commits first (and refuses this) or finds no role.
 * Null when the role is unknown.
 */
export async function deleteDraftRoleTx(tx: Tx, roleId: string): Promise<{ status: "draft" } | null> {
  const role = await lockRole(tx, roleId);
  if (!role) return null;
  if (role.status !== "draft") throw new HiringInputError("role_not_draft", DELETE_NOT_DRAFT_MESSAGE);
  const [hold] = await tx
    .select({ id: schema.legalHold.id })
    .from(schema.legalHold)
    .where(and(eq(schema.legalHold.roleId, roleId), isNull(schema.legalHold.releasedAt)))
    .limit(1);
  if (hold) throw new HiringInputError("role_on_hold_legal", DELETE_ON_HOLD_MESSAGE);
  const [candidate] = await tx.select({ id: schema.application.id }).from(schema.application).where(eq(schema.application.roleId, roleId)).limit(1);
  if (candidate) throw new HiringInputError("role_has_candidates", DELETE_HAS_CANDIDATES_MESSAGE);

  // Every foreign key to the role, and to a share link of it. With no applications, share_link_application is empty.
  const links = tx.select({ id: schema.shareLink.id }).from(schema.shareLink).where(eq(schema.shareLink.roleId, roleId));
  await tx.delete(schema.shareLinkViewer).where(inArray(schema.shareLinkViewer.shareLinkId, links));
  await tx.delete(schema.shareLink).where(eq(schema.shareLink.roleId, roleId));
  await tx.delete(schema.jobBoardPost).where(eq(schema.jobBoardPost.roleId, roleId));
  await tx.delete(schema.roleTeamMember).where(eq(schema.roleTeamMember.roleId, roleId));
  await tx.delete(schema.legalHold).where(eq(schema.legalHold.roleId, roleId));
  await tx.delete(schema.roleSetupVersion).where(eq(schema.roleSetupVersion.roleId, roleId));
  await tx.delete(schema.role).where(eq(schema.role.id, roleId));
  return { status: "draft" };
}
