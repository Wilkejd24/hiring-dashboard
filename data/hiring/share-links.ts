import { and, count, eq, inArray, isNull } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { recordAuditEvent } from "@/data/core/audit";
import { hashLinkToken, makeLinkToken } from "@/data/core/review-session";
import type { Tx } from "@/data/platform/db";
import { HiringInputError } from "./errors";
import { appendHistoryTx } from "./history";
import { acceptsCandidates } from "./model";
import { notArchivedSql } from "./archive";
import * as schema from "./schema";
import { uuid, APPLICATION_NOT_SHAREABLE, type CreateShareLinkInput, ROLE_NOT_SHAREABLE, PICK_ONE, type LinkApplicationsInput, LINK_REVOKED } from "./share-link-input";

/**
 * Share links (story 3.3, E03-REQ-15..36, AD-24..AD-28). Every operation takes
 * an open transaction and checks no permission: staff reach them through
 * `data/access/share-links.ts`, link holders through `data/access/review.ts`
 * (`withLinkAccess`). The token exists only in `createShareLinkTx`'s return
 * value; only its SHA-256 is stored. Labels and viewer names live here and
 * never go into history or audit details (AD-4).
 */

async function lockRoleShare(tx: Tx, roleId: string) {
  if (!uuid.safeParse(roleId).success) return null;
  const [row] = await tx.select({ id: schema.role.id, status: schema.role.status }).from(schema.role).where(eq(schema.role.id, roleId)).for("share");
  return row ?? null;
}

/** Refuses (whole call) any id that is not an open, unarchived application of `roleId` (E03-REQ-19, T18, E06-REQ-28). */
async function assertOpenApplicationsOfRole(tx: Tx, roleId: string, applicationIds: string[]) {
  if (applicationIds.length === 0) return;
  const rows = await tx
    .select({ id: schema.application.id })
    .from(schema.application)
    .where(
      and(inArray(schema.application.id, applicationIds), eq(schema.application.roleId, roleId), isNull(schema.application.outcome), notArchivedSql),
    )
    .for("share");
  if (rows.length !== applicationIds.length) throw new HiringInputError("application_not_shareable", APPLICATION_NOT_SHAREABLE);
}

export type CreatedShareLink = { id: string; roleId: string; token: string; applicationIds: string[] };

/**
 * E03-REQ-15..19: an Active link for an Open or On hold role with the picked
 * open applications of that role; history `shared` on each. Null when the
 * role is unknown. The token is returned here once and never stored.
 */
export async function createShareLinkTx(tx: Tx, roleId: string, userId: string, input: CreateShareLinkInput): Promise<CreatedShareLink | null> {
  const role = await lockRoleShare(tx, roleId);
  if (!role) return null;
  if (!acceptsCandidates(role.status)) throw new HiringInputError("role_not_shareable", ROLE_NOT_SHAREABLE);
  if (input.applicationIds.length === 0) throw new HiringInputError("invalid_input", PICK_ONE, { applicationIds: PICK_ONE });
  await assertOpenApplicationsOfRole(tx, roleId, input.applicationIds);
  const id = uuidv7();
  const token = makeLinkToken();
  const now = new Date();
  await tx.insert(schema.shareLink).values({
    id,
    roleId,
    label: input.label,
    tokenHash: await hashLinkToken(token),
    createdBy: userId,
    createdAt: now,
    updatedAt: now,
  });
  await tx
    .insert(schema.shareLinkApplication)
    .values(input.applicationIds.map((applicationId) => ({ shareLinkId: id, roleId, applicationId, addedBy: userId, addedAt: now })));
  for (const applicationId of input.applicationIds) {
    await appendHistoryTx(tx, { applicationId, actorUserId: userId, kind: "shared", subjectId: id });
  }
  return { id, roleId, token, applicationIds: input.applicationIds };
}

async function lockLink(tx: Tx, linkId: string) {
  if (!uuid.safeParse(linkId).success) return null;
  const [row] = await tx
    .select({ id: schema.shareLink.id, roleId: schema.shareLink.roleId, revokedAt: schema.shareLink.revokedAt })
    .from(schema.shareLink)
    .where(eq(schema.shareLink.id, linkId))
    .for("update");
  return row ?? null;
}

async function pickCount(tx: Tx, linkId: string): Promise<number> {
  const [row] = await tx.select({ n: count() }).from(schema.shareLinkApplication).where(eq(schema.shareLinkApplication.shareLinkId, linkId));
  return Number(row?.n ?? 0);
}

export type LinkApplicationsChange = { linkId: string; roleId: string; added: string[]; removed: string[]; applicationCount: number };

/**
 * E03-REQ-18, 19, 23: adds and removes picks on an Active link. A revoked
 * link refuses every change; an application of another role, or a Declined
 * or Withdrew one, refuses the whole change. History `shared` / `unshared`
 * per application actually added or removed. Null when the link is unknown.
 */
export async function setLinkApplicationsTx(
  tx: Tx,
  linkId: string,
  userId: string,
  input: LinkApplicationsInput,
): Promise<LinkApplicationsChange | null> {
  if (!uuid.safeParse(linkId).success) return null;
  // Lock order as in a role close-out: the role first, then the link.
  const [found] = await tx.select({ roleId: schema.shareLink.roleId }).from(schema.shareLink).where(eq(schema.shareLink.id, linkId));
  if (!found) return null;
  const role = await lockRoleShare(tx, found.roleId);
  const link = await lockLink(tx, linkId);
  if (!link) return null;
  if (link.revokedAt || !role || !acceptsCandidates(role.status)) throw new HiringInputError("link_revoked", LINK_REVOKED);
  const current = new Set(
    (
      await tx
        .select({ id: schema.shareLinkApplication.applicationId })
        .from(schema.shareLinkApplication)
        .where(eq(schema.shareLinkApplication.shareLinkId, linkId))
    ).map((r) => r.id),
  );
  const removeSet = new Set(input.remove);
  const add = input.add.filter((id) => !current.has(id) && !removeSet.has(id));
  const remove = input.remove.filter((id) => current.has(id));
  await assertOpenApplicationsOfRole(tx, link.roleId, add);
  const now = new Date();
  if (add.length > 0) {
    await tx
      .insert(schema.shareLinkApplication)
      .values(add.map((applicationId) => ({ shareLinkId: linkId, roleId: link.roleId, applicationId, addedBy: userId, addedAt: now })));
  }
  if (remove.length > 0) {
    await tx
      .delete(schema.shareLinkApplication)
      .where(and(eq(schema.shareLinkApplication.shareLinkId, linkId), inArray(schema.shareLinkApplication.applicationId, remove)));
  }
  for (const applicationId of add) await appendHistoryTx(tx, { applicationId, actorUserId: userId, kind: "shared", subjectId: linkId });
  for (const applicationId of remove) await appendHistoryTx(tx, { applicationId, actorUserId: userId, kind: "unshared", subjectId: linkId });
  if (add.length > 0 || remove.length > 0) await tx.update(schema.shareLink).set({ updatedAt: now }).where(eq(schema.shareLink.id, linkId));
  return { linkId, roleId: link.roleId, added: add, removed: remove, applicationCount: await pickCount(tx, linkId) };
}

export type RevokedLink = { linkId: string; roleId: string; applicationCount: number };

/** E03-REQ-21, 23: revokes an Active link (reason `revoked`). A revoked link refuses. Null when unknown. */
export async function revokeShareLinkTx(tx: Tx, linkId: string, userId: string): Promise<RevokedLink | null> {
  const link = await lockLink(tx, linkId);
  if (!link) return null;
  if (link.revokedAt) throw new HiringInputError("link_revoked", LINK_REVOKED);
  const now = new Date();
  await tx
    .update(schema.shareLink)
    .set({ revokedAt: now, revokedBy: userId, revokeReason: "revoked", updatedAt: now })
    .where(eq(schema.shareLink.id, linkId));
  return { linkId, roleId: link.roleId, applicationCount: await pickCount(tx, linkId) };
}

/**
 * E03-REQ-20: revokes every Active link of the role (reason `role_ended`),
 * called by `changeRoleStatusTx` for Filled and Closed in the same
 * transaction. Writes one `share_link.revoked` audit event per link (T17).
 */
export async function revokeRoleLinksTx(tx: Tx, roleId: string, userId: string | null): Promise<string[]> {
  const now = new Date();
  const revoked = await tx
    .update(schema.shareLink)
    .set({ revokedAt: now, revokedBy: userId, revokeReason: "role_ended", updatedAt: now })
    .where(and(eq(schema.shareLink.roleId, roleId), isNull(schema.shareLink.revokedAt)))
    .returning({ id: schema.shareLink.id });
  for (const { id } of revoked) {
    await recordAuditEvent(tx, {
      actorUserId: userId,
      action: "share_link.revoked",
      outcome: "allowed",
      recordType: "share_link",
      recordId: id,
      details: { roleId, reason: "role_ended", applicationCount: await pickCount(tx, id) },
    });
  }
  return revoked.map((r) => r.id);
}
