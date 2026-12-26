// Deletes the share links of ended roles that have no application left.

import { and, count, eq, getTableName, inArray, isNull, sql } from "drizzle-orm";
import type { Tx } from "@/data/platform/db";
import { PURGE_STARTS_ON } from "./retention";
import * as schema from "./schema";
import { type DeletedRows, deleteWhere, PURGE_BATCH } from "./purge-rows";

/**
 * When the role is Filled or Closed, has no application left and no active
 * legal hold, deletes its share links and their viewers (viewer names are
 * personal data); otherwise deletes nothing. The role itself stays. The
 * caller locks the role `FOR UPDATE` first, so a hold being placed (which
 * locks the role too) is waited for and then seen here.
 */
export async function deleteEndedRoleShareLinksTx(tx: Tx, roleId: string): Promise<DeletedRows> {
  const none: DeletedRows = { rows: {}, filesQueued: 0 };
  const [r] = await tx.select({ status: schema.role.status }).from(schema.role).where(eq(schema.role.id, roleId));
  if (!r || (r.status !== "filled" && r.status !== "closed")) return none;
  const [held] = await tx
    .select({ id: schema.legalHold.id })
    .from(schema.legalHold)
    .where(and(eq(schema.legalHold.roleId, roleId), isNull(schema.legalHold.releasedAt)));
  if (held) return none;
  const [{ left }] = await tx.select({ left: count() }).from(schema.application).where(eq(schema.application.roleId, roleId));
  if (left > 0) return none;
  const links = (await tx.select({ id: schema.shareLink.id }).from(schema.shareLink).where(eq(schema.shareLink.roleId, roleId))).map((l) => l.id);
  if (links.length === 0) return none;
  // No share_link_application can be left: every application of the role is gone.
  const viewers = await deleteWhere(tx, schema.shareLinkViewer, inArray(schema.shareLinkViewer.shareLinkId, links));
  const deleted = await deleteWhere(tx, schema.shareLink, eq(schema.shareLink.roleId, roleId));
  return { rows: { [getTableName(schema.shareLinkViewer)]: viewers, [getTableName(schema.shareLink)]: deleted }, filesQueued: 0 };
}

/**
 * Filled or Closed roles with no application and at least one share link, and
 * no active role hold: their dead links still hold viewer names. Before
 * `PURGE_STARTS_ON`, none.
 */
export async function endedEmptyRolesWithLinksTx(tx: Tx, now: Date): Promise<string[]> {
  if (now.getTime() < PURGE_STARTS_ON.getTime()) return [];
  const rows = await tx
    .select({ id: schema.role.id })
    .from(schema.role)
    .where(
      and(
        inArray(schema.role.status, ["filled", "closed"]),
        sql`not exists (select 1 from ${schema.application} where ${schema.application.roleId} = ${schema.role.id})`,
        sql`exists (select 1 from ${schema.shareLink} where ${schema.shareLink.roleId} = ${schema.role.id})`,
        sql`not exists (select 1 from ${schema.legalHold} where ${schema.legalHold.releasedAt} is null and ${schema.legalHold.roleId} = ${schema.role.id})`,
      ),
    )
    .limit(PURGE_BATCH);
  return rows.map((r) => r.id);
}

/**
 * Deletes an ended, empty role's share links and viewers after locking the
 * role; `deleteEndedRoleShareLinksTx` re-checks status, applications and
 * holds under that lock (a hold placed meanwhile wins: nothing deleted).
 */
export async function purgeEndedRoleShareLinksTx(tx: Tx, roleId: string): Promise<DeletedRows> {
  await tx.select({ id: schema.role.id }).from(schema.role).where(eq(schema.role.id, roleId)).for("update");
  return deleteEndedRoleShareLinksTx(tx, roleId);
}
