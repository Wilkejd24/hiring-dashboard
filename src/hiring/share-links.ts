import { and, asc, count, desc, eq, gte, inArray, isNull, not, sql } from "drizzle-orm";
import { isQuestionnaireFileSql } from "./questionnaire-file";
import { v7 as uuidv7 } from "uuid";
import * as z from "zod";
import { recordAuditEvent } from "@/src/core/audit";
import type { DocumentMediaType } from "@/src/core/document-types";
import { hashLinkToken, makeLinkToken } from "@/src/core/review-session";
import { auditEvent, document, person, user } from "@/src/core/schema";
import type { Tx } from "@/src/platform/db";
import { HiringInputError } from "./errors";
import { appendHistoryTx } from "./history";
import { acceptsCandidates, type RoleStatus } from "./model";
import { notArchivedSql } from "./archive";
import * as schema from "./schema";

/**
 * Share links (story 3.3, E03-REQ-15..36, AD-24..AD-28). Every operation takes
 * an open transaction and checks no permission: staff reach them through
 * `src/access/share-links.ts`, link holders through `src/access/review.ts`
 * (`withLinkAccess`). The token exists only in `createShareLinkTx`'s return
 * value; only its SHA-256 is stored. Labels and viewer names live here and
 * never go into history or audit details (AD-4).
 */

const uuid = z.uuid();

export const SHARE_LINK_LABEL_MAX = 60;
export const VIEWER_NAME_MAX = 80;
/** AD-28: unknown tokens per address hash in the window before the address is refused. */
export const SHARE_LINK_MISS_LIMIT = 20;
/** AD-28: the miss window, and how long the address is then refused. */
export const SHARE_LINK_MISS_WINDOW_MS = 10 * 60 * 1000;

export const ROLE_NOT_SHAREABLE = "Only an Open or On hold role can be shared.";
export const LINK_REVOKED = "This link was revoked. Create a new one.";
export const APPLICATION_NOT_SHAREABLE = "Only this role's open candidates can be on its link.";
export const PICK_ONE = "Pick at least one candidate.";

const noNul = (text: string) => !text.includes("\u0000");

const labelSchema = z
  .string({ error: "Enter a label." })
  .trim()
  .min(1, { error: "Enter a label." })
  .max(SHARE_LINK_LABEL_MAX, { error: `Keep the label to ${SHARE_LINK_LABEL_MAX} characters or fewer.` })
  .refine(noNul, { error: "Remove the unusual character from the label." });

const idList = z.array(uuid, { error: "Check the candidates." }).max(500).transform((ids) => [...new Set(ids)]);

/** E03-REQ-15, 18: label 1–60 characters, at least one candidate. */
export const createShareLinkSchema = z.object({
  label: labelSchema,
  applicationIds: idList.refine((ids) => ids.length > 0, { error: PICK_ONE }),
});
export type CreateShareLinkInput = z.infer<typeof createShareLinkSchema>;

/** E03-REQ-18: applications to add and to remove. */
export const linkApplicationsSchema = z.object({ add: idList.default([]), remove: idList.default([]) });
export type LinkApplicationsInput = z.infer<typeof linkApplicationsSchema>;

/** E03-REQ-26: the name a link holder types, 1–80 characters, trimmed. */
export const viewerNameSchema = z
  .string({ error: "Enter your name." })
  .trim()
  .min(1, { error: "Enter your name." })
  .max(VIEWER_NAME_MAX, { error: `Keep your name to ${VIEWER_NAME_MAX} characters or fewer.` })
  .refine(noNul, { error: "Remove the unusual character from your name." });

/** Names one network address may give on one link in an hour (kind `share_link_name`). */
export const NAMES_PER_ADDRESS_PER_HOUR = 10;
export const NAME_LIMIT_MESSAGE = "Too many names from this network. Try again later.";
/** `share_link.opened` events recorded per address per link in an hour (kind `share_link_open`). */
export const OPENS_RECORDED_PER_ADDRESS_PER_HOUR = 10;
/** The staff card shows this many viewers, most recently seen first ("and N more"). */
export const VIEWERS_SHOWN = 50;

export const shareLinkIdSchema = uuid;

/** A link is alive while it is not revoked and its role is Open or On hold (INV-2). */
export function linkIsAlive(link: { revokedAt: Date | null; roleStatus: RoleStatus }): boolean {
  return link.revokedAt === null && acceptsCandidates(link.roleStatus);
}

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

// ---- Link holders (through withLinkAccess) ----

export type LinkState = { id: string; roleId: string; roleTitle: string; alive: boolean };

/**
 * The link and its role as stored now, or null when unknown. `lock` takes
 * `FOR SHARE` on the link row (write paths, T17: a revoke waits, or the
 * write sees the revoke).
 */
export async function linkStateTx(tx: Tx, linkId: string, opts: { lock?: boolean } = {}): Promise<LinkState | null> {
  if (!uuid.safeParse(linkId).success) return null;
  const query = tx
    .select({
      id: schema.shareLink.id,
      roleId: schema.shareLink.roleId,
      revokedAt: schema.shareLink.revokedAt,
      roleTitle: schema.role.title,
      roleStatus: schema.role.status,
    })
    .from(schema.shareLink)
    .innerJoin(schema.role, eq(schema.role.id, schema.shareLink.roleId))
    .where(eq(schema.shareLink.id, linkId));
  const [row] = opts.lock ? await query.for("share", { of: schema.shareLink }) : await query;
  if (!row) return null;
  return { id: row.id, roleId: row.roleId, roleTitle: row.roleTitle, alive: linkIsAlive(row) };
}

/** AD-24: the link a token names (by its SHA-256), alive or not; null when no link has it. */
export async function resolveTokenTx(tx: Tx, token: string): Promise<LinkState | null> {
  const hash = await hashLinkToken(token);
  const [row] = await tx.select({ id: schema.shareLink.id }).from(schema.shareLink).where(eq(schema.shareLink.tokenHash, hash));
  return row ? linkStateTx(tx, row.id) : null;
}

/** True when the viewer row exists on this link (no write). */
export async function viewerOnLinkTx(tx: Tx, linkId: string, viewerId: string): Promise<boolean> {
  if (!uuid.safeParse(viewerId).success) return false;
  const [row] = await tx
    .select({ id: schema.shareLinkViewer.id })
    .from(schema.shareLinkViewer)
    .where(and(eq(schema.shareLinkViewer.id, viewerId), eq(schema.shareLinkViewer.shareLinkId, linkId)));
  return Boolean(row);
}

/**
 * Counts one attempt of `kind` for `keyHash` when fewer than `limit` were
 * counted in the last hour, and returns true; returns false (nothing
 * written) at the limit. Serialized per key by an advisory lock. Rows are
 * pruned after 2 days by the cron tick.
 */
export async function countAttemptWithinHourTx(
  tx: Tx,
  kind: "share_link_name" | "share_link_open",
  keyHash: string,
  limit: number,
  now: Date = new Date(),
): Promise<boolean> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`${kind}:${keyHash}`}, 0))`);
  const [row] = await tx
    .select({ n: count() })
    .from(schema.intakeAttempt)
    .where(
      and(
        eq(schema.intakeAttempt.kind, kind),
        eq(schema.intakeAttempt.keyHash, keyHash),
        gte(schema.intakeAttempt.createdAt, new Date(now.getTime() - 60 * 60 * 1000)),
      ),
    );
  if (Number(row?.n ?? 0) >= limit) return false;
  await tx.insert(schema.intakeAttempt).values({ id: uuidv7(), kind, keyHash, createdAt: now });
  return true;
}

/** True when the document exists and was removed (AD-27 refusal rule `removed`). */
export async function documentRemovedTx(tx: Tx, documentId: string): Promise<boolean> {
  if (!uuid.safeParse(documentId).success) return false;
  const [row] = await tx.select({ removedAt: document.removedAt }).from(document).where(eq(document.id, documentId));
  return Boolean(row?.removedAt);
}

/** E03-REQ-26: a new viewer on the link (the name step). */
export async function addViewerTx(tx: Tx, linkId: string, name: string): Promise<string> {
  const id = uuidv7();
  const now = new Date();
  await tx.insert(schema.shareLinkViewer).values({ id, shareLinkId: linkId, name, firstSeenAt: now, lastSeenAt: now });
  return id;
}

/** E03-REQ-24: marks the viewer's last open. False when the viewer is not on this link. */
export async function touchViewerTx(tx: Tx, linkId: string, viewerId: string): Promise<boolean> {
  if (!uuid.safeParse(viewerId).success) return false;
  const rows = await tx
    .update(schema.shareLinkViewer)
    .set({ lastSeenAt: new Date() })
    .where(and(eq(schema.shareLinkViewer.id, viewerId), eq(schema.shareLinkViewer.shareLinkId, linkId)))
    .returning({ id: schema.shareLinkViewer.id });
  return rows.length === 1;
}

/** E03-REQ-28: the application is picked on the link and has no Declined or Withdrew outcome (Hired stays). */
export async function applicationOnLinkTx(tx: Tx, linkId: string, applicationId: string): Promise<boolean> {
  if (!uuid.safeParse(applicationId).success) return false;
  const [row] = await tx
    .select({ id: schema.application.id })
    .from(schema.shareLinkApplication)
    .innerJoin(schema.application, eq(schema.application.id, schema.shareLinkApplication.applicationId))
    .where(and(eq(schema.shareLinkApplication.shareLinkId, linkId), eq(schema.shareLinkApplication.applicationId, applicationId), shownOutcome()))
    .limit(1);
  return Boolean(row);
}

/**
 * Declined and Withdrew applications drop off every link (E03-REQ-28), and so
 * do archived people's (E06-REQ-28) until they are unarchived.
 */
function shownOutcome() {
  return sql`((${schema.application.outcome} is null or ${schema.application.outcome} not in ('declined', 'withdrew')) and ${notArchivedSql})`;
}

/** E03-REQ-27: the list page. Exactly these keys; nothing else about a candidate. */
export type ReviewList = { roleTitle: string; candidates: { applicationId: string; name: string }[] };

export async function reviewPageTx(tx: Tx, link: LinkState): Promise<ReviewList> {
  const rows = await tx
    .select({ applicationId: schema.application.id, name: person.name })
    .from(schema.shareLinkApplication)
    .innerJoin(schema.application, eq(schema.application.id, schema.shareLinkApplication.applicationId))
    .innerJoin(person, eq(person.id, schema.application.personId))
    .where(and(eq(schema.shareLinkApplication.shareLinkId, link.id), shownOutcome()))
    .orderBy(asc(person.name), asc(schema.application.id));
  return { roleTitle: link.roleTitle, candidates: rows.map((r) => ({ applicationId: r.applicationId, name: r.name })) };
}

export type ReviewDocument = { id: string; fileName: string; mediaType: DocumentMediaType; sizeBytes: number };
export type ReviewWriteup = { summary: string; strengths: string; concerns: string; questions: string };

/** E03-REQ-27: one candidate page. Exactly these keys: never email, phone, notes, rating, stage, outcome or history. */
export type ReviewCandidate = {
  roleTitle: string;
  applicationId: string;
  name: string;
  writeup: ReviewWriteup | null;
  documents: ReviewDocument[];
};

/** Null when the application is not shown on the link (call `applicationOnLinkTx` first; this re-checks). */
export async function reviewCandidateTx(tx: Tx, link: LinkState, applicationId: string): Promise<ReviewCandidate | null> {
  if (!(await applicationOnLinkTx(tx, link.id, applicationId))) return null;
  const [app] = await tx
    .select({ applicationId: schema.application.id, name: person.name })
    .from(schema.application)
    .innerJoin(person, eq(person.id, schema.application.personId))
    .where(eq(schema.application.id, applicationId));
  if (!app) return null;
  const [w] = await tx
    .select({
      summary: schema.candidateWriteup.summary,
      strengths: schema.candidateWriteup.strengths,
      concerns: schema.candidateWriteup.concerns,
      questions: schema.candidateWriteup.questions,
    })
    .from(schema.candidateWriteup)
    .where(eq(schema.candidateWriteup.applicationId, applicationId));
  const documents = await tx
    .select({ id: document.id, fileName: document.fileName, mediaType: document.mediaType, sizeBytes: document.sizeBytes })
    .from(schema.applicationDocument)
    .innerJoin(document, eq(document.id, schema.applicationDocument.documentId))
    // Step answers are not shown to link holders, so neither is a questionnaire attached as a file.
    .where(and(eq(schema.applicationDocument.applicationId, applicationId), isNull(document.removedAt), not(isQuestionnaireFileSql)))
    .orderBy(asc(document.uploadedAt), asc(document.id));
  return {
    roleTitle: link.roleTitle,
    applicationId: app.applicationId,
    name: app.name,
    writeup: w ? { summary: w.summary, strengths: w.strengths, concerns: w.concerns, questions: w.questions } : null,
    documents: documents.map((d) => ({ id: d.id, fileName: d.fileName, mediaType: d.mediaType, sizeBytes: d.sizeBytes })),
  };
}

/** E03-REQ-29, 30: a document not removed, of an application shown on the link; else null. */
export async function reviewDocumentTx(
  tx: Tx,
  linkId: string,
  documentId: string,
): Promise<{ documentId: string; applicationId: string; mediaType: DocumentMediaType } | null> {
  if (!uuid.safeParse(documentId).success) return null;
  const [row] = await tx
    .select({ documentId: document.id, applicationId: schema.applicationDocument.applicationId, mediaType: document.mediaType })
    .from(document)
    .innerJoin(schema.applicationDocument, eq(schema.applicationDocument.documentId, document.id))
    .where(and(eq(document.id, documentId), isNull(document.removedAt), not(isQuestionnaireFileSql)));
  if (!row) return null;
  return (await applicationOnLinkTx(tx, linkId, row.applicationId)) ? row : null;
}

// ---- The guessing throttle (AD-28) ----

/**
 * True while the address is refused: it had 20 unknown tokens within 10
 * minutes, the last of them less than 10 minutes ago. Requests while refused
 * write nothing, so the newest miss is the one that crossed the limit.
 * Takes the address's advisory lock for the rest of the transaction.
 */
export async function addressThrottledTx(tx: Tx, addressKey: string, now: Date = new Date()): Promise<boolean> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`share-miss:${addressKey}`}, 0))`);
  const recent = await tx
    .select({ createdAt: schema.intakeAttempt.createdAt })
    .from(schema.intakeAttempt)
    .where(
      and(
        eq(schema.intakeAttempt.kind, "share_link_miss"),
        eq(schema.intakeAttempt.keyHash, addressKey),
        gte(schema.intakeAttempt.createdAt, new Date(now.getTime() - 2 * SHARE_LINK_MISS_WINDOW_MS)),
      ),
    )
    .orderBy(desc(schema.intakeAttempt.createdAt))
    .limit(SHARE_LINK_MISS_LIMIT);
  if (recent.length < SHARE_LINK_MISS_LIMIT) return false;
  const newest = recent[0].createdAt.getTime();
  const oldest = recent[recent.length - 1].createdAt.getTime();
  return newest - oldest <= SHARE_LINK_MISS_WINDOW_MS && now.getTime() - newest < SHARE_LINK_MISS_WINDOW_MS;
}

/**
 * AD-28: counts one unknown token (an `intake_attempt` row of kind
 * `share_link_miss`, pruned after 2 days by the cron tick). Returns true when
 * this miss crossed the limit (the caller writes one `share_link.throttled`).
 */
export async function recordMissTx(tx: Tx, addressKey: string, now: Date = new Date()): Promise<boolean> {
  await tx.insert(schema.intakeAttempt).values({ id: uuidv7(), kind: "share_link_miss", keyHash: addressKey, createdAt: now });
  return addressThrottledTx(tx, addressKey, now);
}
