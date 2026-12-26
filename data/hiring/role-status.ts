// Moves a role along its statuses, closing out its open applications.

import { and, asc, eq, isNull } from "drizzle-orm";
import type { Tx } from "@/data/platform/db";
import { HiringInputError } from "./errors";
import { appendHistoryTx } from "./history";
import {
  canChangeRoleStatus,
  needsAttachmentCount,
  roleStatusLabel,
  type RoleStatus,
} from "./model";
import * as schema from "./schema";
import { revokeRoleLinksTx } from "./share-links";
import { type RoleSummary, lockRole, summary } from "./roles";

export type RoleStatusChange = {
  role: RoleSummary;
  from: RoleStatus;
  to: RoleStatus;
  /** The open applications declined at close-out (E02-REQ-49); empty otherwise. */
  declinedApplicationIds: string[];
  /** E03-REQ-20: share links revoked because the role became Filled or Closed. */
  revokedShareLinkIds: string[];
};

const DECLINE_REASON_MESSAGE = "Enter the reason the open applications are declined with.";

/**
 * E02-REQ-03, 06, 41, 46, 49: moves a role along the status diagram. Draft →
 * Open locks version 1. Filled and Closed need the emailed-attachment count and,
 * when applications are still open, one decline reason: every open application
 * becomes Declined with it (history per application; Hired ones untouched) and
 * the role records who closed it and when. Leaving Closed clears all of that.
 * E03-REQ-20: Filled and Closed also revoke every Active share link of the
 * role (`role_ended`, one `share_link.revoked` event each) in this transaction.
 */
export async function changeRoleStatusTx(
  tx: Tx,
  roleId: string,
  to: RoleStatus,
  opts: { attachmentCount?: number; declineReason?: string; actorUserId?: string | null } = {},
): Promise<RoleStatusChange | null> {
  const role = await lockRole(tx, roleId);
  if (!role) return null;
  const from = role.status;
  if (!canChangeRoleStatus(from, to)) {
    throw new HiringInputError(
      "status_not_allowed",
      `A role that is ${roleStatusLabel(from)} can't change to ${roleStatusLabel(to)}.`,
      undefined,
      { from, to },
    );
  }
  const count = opts.attachmentCount;
  if (needsAttachmentCount(to) && (count === undefined || !Number.isInteger(count) || count < 0)) {
    const message = "Enter how many documents were emailed as attachments during this hire (0 if none).";
    throw new HiringInputError("attachment_count_required", message, { attachmentCount: message });
  }
  const closing = needsAttachmentCount(to);
  const open = closing
    ? await tx
        .select({ id: schema.application.id, stageId: schema.application.stageId })
        .from(schema.application)
        .where(and(eq(schema.application.roleId, roleId), isNull(schema.application.outcome)))
        .orderBy(asc(schema.application.createdAt), asc(schema.application.id))
        .for("update")
    : [];
  const reason = opts.declineReason?.trim() || null;
  if (open.length > 0 && !reason) {
    throw new HiringInputError("decline_reason_required", DECLINE_REASON_MESSAGE, { declineReason: DECLINE_REASON_MESSAGE });
  }
  const now = new Date();
  for (const app of open) {
    await tx
      .update(schema.application)
      .set({ outcome: "declined", outcomeReason: reason, decidedAt: now, updatedAt: now })
      .where(eq(schema.application.id, app.id));
    await appendHistoryTx(tx, {
      applicationId: app.id,
      actorUserId: opts.actorUserId ?? null,
      kind: "declined",
      fromValue: app.stageId,
      toValue: "declined",
      reason,
    });
  }
  if (from === "draft") {
    await tx
      .update(schema.roleSetupVersion)
      .set({ lockedAt: now })
      .where(and(eq(schema.roleSetupVersion.roleId, roleId), isNull(schema.roleSetupVersion.lockedAt)));
  }
  await tx
    .update(schema.role)
    .set({
      status: to,
      attachmentCount: closing ? count! : null,
      closedAt: closing ? now : null,
      closedBy: closing ? (opts.actorUserId ?? null) : null,
      closeOutReason: closing ? reason : null,
      closeOutDeclinedCount: closing ? open.length : null,
      updatedAt: now,
    })
    .where(eq(schema.role.id, roleId));
  const revokedShareLinkIds = closing ? await revokeRoleLinksTx(tx, roleId, opts.actorUserId ?? null) : [];
  return { role: await summary(tx, roleId), from, to, declinedApplicationIds: open.map((a) => a.id), revokedShareLinkIds };
}
