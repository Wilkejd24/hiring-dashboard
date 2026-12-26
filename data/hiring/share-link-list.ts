// Lists a role's share links for staff, with their picks and viewers.

import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { auditEvent, user } from "@/data/core/schema";
import type { Tx } from "@/data/platform/db";
import { notArchivedSql } from "./archive";
import * as schema from "./schema";
import { uuid } from "./share-link-input";
import { shownOutcome } from "./share-link-review";

/** The staff card shows this many viewers, most recently seen first ("and N more"). */
export const VIEWERS_SHOWN = 50;

export type ShareLinkViewerItem = { id: string; name: string; firstSeenAt: Date; lastSeenAt: Date };

export type ShareLinkItem = {
  id: string;
  label: string;
  status: "active" | "revoked";
  revokeReason: schema.ShareLinkRevokeReason | null;
  revokedAt: Date | null;
  createdAt: Date;
  createdByName: string;
  /** Every picked application (for editing picks). */
  applicationIds: string[];
  /** E03-REQ-24: picked candidates link holders see now (no outcome, or Hired). */
  candidateCount: number;
  /** E03-REQ-24: the VIEWERS_SHOWN most recently seen viewers. */
  viewers: ShareLinkViewerItem[];
  /** Every viewer of the link (the card says "and N more" past VIEWERS_SHOWN). */
  viewerCount: number;
  /**
   * Story 7.7 (E07-REQ-86): each viewer name once, with how many times it was
   * entered on the link (one per visit that asked for a name), the first and
   * the last time seen; most recently seen first.
   */
  viewerSummary: ShareLinkViewerSummary[];
};

export type ShareLinkViewerSummary = { name: string; opens: number; firstSeenAt: Date; lastSeenAt: Date };

export type RoleShareLinks = {
  links: ShareLinkItem[];
  /** E03-REQ-35 (OKR-3): distinct applications of the role a link holder opened. */
  openedCount: number;
};

/**
 * E03-REQ-35: distinct applications of the role with an allowed
 * `review.candidate_viewed` event (counted from the audit log, so nothing
 * extra is stored and the count survives a revoke).
 */
export async function linkOpenedCountTx(tx: Tx, roleId: string): Promise<number> {
  const [row] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.application)
    .where(
      and(
        eq(schema.application.roleId, roleId),
        sql`exists (select 1 from ${auditEvent} where ${auditEvent.recordId} = ${schema.application.id}::text and ${auditEvent.action} = 'review.candidate_viewed' and ${auditEvent.outcome} = 'allowed' and ${auditEvent.recordType} = 'application')`,
      ),
    );
  return row?.n ?? 0;
}

/** E07-REQ-86: one entry per viewer name (ignoring case), most recently seen first. */
function summarizeViewers(rows: { name: string; firstSeenAt: Date; lastSeenAt: Date }[]): ShareLinkViewerSummary[] {
  const byName = new Map<string, ShareLinkViewerSummary>();
  for (const v of rows) {
    const key = v.name.trim().toLowerCase();
    const have = byName.get(key);
    if (!have) {
      byName.set(key, { name: v.name, opens: 1, firstSeenAt: v.firstSeenAt, lastSeenAt: v.lastSeenAt });
      continue;
    }
    have.opens += 1;
    if (v.firstSeenAt < have.firstSeenAt) have.firstSeenAt = v.firstSeenAt;
    if (v.lastSeenAt > have.lastSeenAt) {
      have.lastSeenAt = v.lastSeenAt;
      have.name = v.name;
    }
  }
  return [...byName.values()].sort((a, b) => b.lastSeenAt.getTime() - a.lastSeenAt.getTime());
}

/** E03-REQ-24, 35: the role's links, newest first, with picks, viewers and the opened count. */
export async function listRoleLinksTx(tx: Tx, roleId: string): Promise<RoleShareLinks | null> {
  if (!uuid.safeParse(roleId).success) return null;
  const [role] = await tx.select({ id: schema.role.id }).from(schema.role).where(eq(schema.role.id, roleId));
  if (!role) return null;
  const links = await tx
    .select({
      id: schema.shareLink.id,
      label: schema.shareLink.label,
      revokedAt: schema.shareLink.revokedAt,
      revokeReason: schema.shareLink.revokeReason,
      createdAt: schema.shareLink.createdAt,
      createdByName: user.name,
    })
    .from(schema.shareLink)
    .innerJoin(user, eq(user.id, schema.shareLink.createdBy))
    .where(eq(schema.shareLink.roleId, roleId))
    .orderBy(desc(schema.shareLink.createdAt), desc(schema.shareLink.id));
  const ids = links.map((l) => l.id);
  const picks = ids.length
    ? await tx
        .select({
          linkId: schema.shareLinkApplication.shareLinkId,
          applicationId: schema.shareLinkApplication.applicationId,
          outcome: schema.application.outcome,
          shown: notArchivedSql.mapWith(Boolean),
        })
        .from(schema.shareLinkApplication)
        .innerJoin(schema.application, eq(schema.application.id, schema.shareLinkApplication.applicationId))
        .where(inArray(schema.shareLinkApplication.shareLinkId, ids))
        .orderBy(asc(schema.shareLinkApplication.addedAt))
    : [];
  const viewers = ids.length
    ? await tx
        .select({
          id: schema.shareLinkViewer.id,
          linkId: schema.shareLinkViewer.shareLinkId,
          name: schema.shareLinkViewer.name,
          firstSeenAt: schema.shareLinkViewer.firstSeenAt,
          lastSeenAt: schema.shareLinkViewer.lastSeenAt,
        })
        .from(schema.shareLinkViewer)
        .where(inArray(schema.shareLinkViewer.shareLinkId, ids))
        .orderBy(desc(schema.shareLinkViewer.lastSeenAt), desc(schema.shareLinkViewer.id))
    : [];
  return {
    links: links.map((l) => {
      const own = picks.filter((p) => p.linkId === l.id);
      return {
        id: l.id,
        label: l.label,
        status: l.revokedAt ? "revoked" : "active",
        revokeReason: l.revokeReason,
        revokedAt: l.revokedAt,
        createdAt: l.createdAt,
        createdByName: l.createdByName,
        applicationIds: own.map((p) => p.applicationId),
        candidateCount: own.filter((p) => p.shown && (p.outcome === null || p.outcome === "hired")).length,
        viewers: viewers
          .filter((v) => v.linkId === l.id)
          .slice(0, VIEWERS_SHOWN)
          .map((v) => ({ id: v.id, name: v.name, firstSeenAt: v.firstSeenAt, lastSeenAt: v.lastSeenAt })),
        viewerCount: viewers.filter((v) => v.linkId === l.id).length,
        viewerSummary: summarizeViewers(viewers.filter((v) => v.linkId === l.id)),
      };
    }),
    openedCount: await linkOpenedCountTx(tx, roleId),
  };
}

/** E03-REQ-25: labels of the Active links that show the application now (not Declined or Withdrew), oldest first. */
export async function activeLinkLabelsTx(tx: Tx, applicationId: string): Promise<string[]> {
  if (!uuid.safeParse(applicationId).success) return [];
  const rows = await tx
    .select({ label: schema.shareLink.label })
    .from(schema.shareLinkApplication)
    .innerJoin(schema.shareLink, eq(schema.shareLink.id, schema.shareLinkApplication.shareLinkId))
    .innerJoin(schema.application, eq(schema.application.id, schema.shareLinkApplication.applicationId))
    .where(and(eq(schema.shareLinkApplication.applicationId, applicationId), isNull(schema.shareLink.revokedAt), shownOutcome()))
    .orderBy(asc(schema.shareLink.createdAt), asc(schema.shareLink.id));
  return rows.map((r) => r.label);
}
