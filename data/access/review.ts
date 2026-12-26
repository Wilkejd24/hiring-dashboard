import * as z from "zod";
import { recordAuditEvent } from "@/data/core/audit";
import {
  isLinkTokenShape,
  pendingCookieName,
  verifyPendingCookie,
  verifyViewerCookie,
  viewerCookieName,
} from "@/data/core/review-session";
import { intakeKeyHash } from "@/data/hiring/intake-rate-limits";
import {
  addressThrottledTx,
  countAttemptWithinHourTx,
  NAME_LIMIT_MESSAGE,
  NAMES_PER_ADDRESS_PER_HOUR,
  OPENS_RECORDED_PER_ADDRESS_PER_HOUR,
  recordMissTx,
  SHARE_LINK_MISS_LIMIT,
  SHARE_LINK_MISS_WINDOW_MS,
} from "@/data/hiring/share-link-limits";
import {
  addViewerTx,
  linkStateTx,
  touchViewerTx,
  resolveTokenTx,
  reviewCandidateTx,
  reviewPageTx,
  type ReviewCandidate,
  type ReviewList,
} from "@/data/hiring/share-link-review";
import { shareLinkIdSchema, viewerNameSchema } from "@/data/hiring/share-link-input";
import { getDb, type Db } from "@/data/platform/db";
import { LinkDeadError, withLinkAccess, type LinkActor } from "./index";

/**
 * Link holders through their own gate (story 3.3, AD-25, AD-26, AD-28).
 * Review pages call only this module. Nothing here takes a staff session,
 * and the only link-holder write is the name step (E03-REQ-32). Audit
 * details carry ids and counts only: never the token, its hash, the label or
 * the viewer's name (AD-4, T4, T15).
 */

export type { ReviewCandidate, ReviewList, LinkActor };

/** Shown when the request has no valid review cookie (expired, signed out by a secret rotation, never opened here). */
export const NO_SESSION_MESSAGE = "Open the link from the hiring manager's email again. If it still doesn't work, ask for a new one.";
/** `/r/open` refusing an address (AD-28). */
export const THROTTLED_MESSAGE = "Too many tries from this network. Wait 10 minutes, then open the link from your email again.";

const uuid = z.uuid();
/** An id from a URL or an action argument: a UUID, lowercased; anything else is null (not found, no event). */
export function reviewId(value: unknown): string | null {
  return typeof value === "string" && uuid.safeParse(value).success ? value.toLowerCase() : null;
}

/** E03-REQ-22: the one dead-link text, for unknown, revoked and ended links alike. */
export const DEAD_LINK_MESSAGE = "This link no longer works. Ask the hiring manager for a new one.";
export const REVIEW_CANDIDATE_NOT_FOUND = "This candidate isn't available on this link.";

export type OpenResult = { kind: "open"; linkId: string } | { kind: "dead" } | { kind: "throttled" };

/**
 * `/r/open` (AD-26, AD-28): exchanges a token for its link id. The token is
 * looked up first, so a live token is never throttled.
 *
 * - Live: the link id, and an allowed `share_link.opened` event, recorded at
 *   most 10 times an hour per address and link (kind `share_link_open`);
 *   past that the person still gets in and nothing is written.
 * - Unknown, revoked or role-ended (or not a token): no audit event. With an
 *   address: refused (`throttled`, nothing written) while the address had 20
 *   such misses in 10 minutes; otherwise one `share_link_miss` row, and the miss
 *   that crosses the limit writes one `share_link.throttled` event (no
 *   address). With no address nothing is written.
 */
export async function openShareLink(token: unknown, address: string | null, now: Date = new Date(), db: Db = getDb()): Promise<OpenResult> {
  const addressKey = address ? await intakeKeyHash(`share-ip:${address}`) : null;
  return db.transaction(async (tx) => {
    const link = isLinkTokenShape(token) ? await resolveTokenTx(tx, token) : null;
    if (link?.alive) {
      const openKey = address ? await intakeKeyHash(`share-open:${link.id}:${address}`) : null;
      if (openKey && !(await countAttemptWithinHourTx(tx, "share_link_open", openKey, OPENS_RECORDED_PER_ADDRESS_PER_HOUR, now))) {
        return { kind: "open", linkId: link.id } as const;
      }
      await recordAuditEvent(tx, {
        actorUserId: null,
        action: "share_link.opened",
        outcome: "allowed",
        recordType: "share_link",
        recordId: link.id,
        details: { actor: "link", shareLinkId: link.id, roleId: link.roleId },
      });
      return { kind: "open", linkId: link.id } as const;
    }
    if (!addressKey) return { kind: "dead" } as const;
    if (await addressThrottledTx(tx, addressKey, now)) return { kind: "throttled" } as const;
    if (await recordMissTx(tx, addressKey, now)) {
      await recordAuditEvent(tx, {
        actorUserId: null,
        action: "share_link.throttled",
        outcome: "refused",
        recordType: "share_link",
        recordId: null,
        details: { actor: "link", limit: SHARE_LINK_MISS_LIMIT, windowMinutes: SHARE_LINK_MISS_WINDOW_MS / 60_000 },
      });
    }
    return { kind: "dead" } as const;
  });
}

/** What the review cookies prove for one link: a named viewer, a pending open (no name yet), or nothing. */
export type ReviewCredential = { kind: "viewer"; actor: LinkActor } | { kind: "pending"; linkId: string } | { kind: "none" };

/**
 * AD-26: reads the two cookies of `linkId` (signature, type prefix, link and
 * age). A valid viewer cookie wins over a pending one. Liveness is not
 * decided here: every request re-reads the link.
 */
export async function reviewCredential(linkId: string, cookie: (name: string) => string | undefined, now: Date = new Date()): Promise<ReviewCredential> {
  if (!shareLinkIdSchema.safeParse(linkId).success) return { kind: "none" };
  const viewer = await verifyViewerCookie(cookie(viewerCookieName(linkId)), linkId, now);
  if (viewer) return { kind: "viewer", actor: { kind: "link", shareLinkId: linkId, viewerId: viewer.viewerId } };
  if (await verifyPendingCookie(cookie(pendingCookieName(linkId)), linkId, now)) return { kind: "pending", linkId };
  return { kind: "none" };
}

/**
 * The name step's page (E03-REQ-26): true while the link is alive. A dead
 * link records a `refused` `share_link.named` event (`link_dead`) and is
 * false. Nothing about a candidate is read.
 */
export async function pendingLinkAlive(linkId: string, db: Db = getDb()): Promise<boolean> {
  return db.transaction(async (tx) => {
    const link = await linkStateTx(tx, linkId);
    if (link?.alive) return true;
    if (link) {
      await recordAuditEvent(tx, {
        actorUserId: null,
        action: "share_link.named",
        outcome: "refused",
        recordType: "share_link",
        recordId: link.id,
        details: { actor: "link", shareLinkId: link.id, rule: "link_dead" },
      });
    }
    return false;
  });
}

export type NameResult = { ok: true; viewerId: string } | { ok: false; message: string };

/**
 * E03-REQ-26, T17: the only link-holder write. Needs a valid pending or
 * viewer cookie (checked by the caller with `reviewCredential`). Reads the
 * link `FOR SHARE`, so a revoke either waits or is seen; dead → a `refused`
 * event and LinkDeadError. A request that already holds a viewer of this
 * link keeps that viewer (nothing written). Otherwise creates the viewer and
 * records `share_link.named` (link and viewer ids, never the name). One
 * network address may give at most 10 names a link an hour (kind
 * `share_link_name`, keyed by link and address); with no address, no limit.
 */
export async function nameViewer(
  credential: ReviewCredential,
  name: unknown,
  address: string | null = null,
  now: Date = new Date(),
  db: Db = getDb(),
): Promise<NameResult> {
  if (credential.kind === "none") throw new LinkDeadError();
  const linkId = credential.kind === "viewer" ? credential.actor.shareLinkId : credential.linkId;
  const parsed = viewerNameSchema.safeParse(name);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Enter your name." };
  const result = await db.transaction(async (tx): Promise<NameResult | null> => {
    const link = await linkStateTx(tx, linkId, { lock: true });
    if (!link?.alive) return null;
    if (credential.kind === "viewer" && (await touchViewerTx(tx, link.id, credential.actor.viewerId))) {
      return { ok: true, viewerId: credential.actor.viewerId };
    }
    const nameKey = address ? await intakeKeyHash(`share-name:${link.id}:${address}`) : null;
    if (nameKey && !(await countAttemptWithinHourTx(tx, "share_link_name", nameKey, NAMES_PER_ADDRESS_PER_HOUR, now))) {
      return { ok: false, message: NAME_LIMIT_MESSAGE };
    }
    const viewerId = await addViewerTx(tx, link.id, parsed.data);
    await recordAuditEvent(tx, {
      actorUserId: null,
      action: "share_link.named",
      outcome: "allowed",
      recordType: "share_link",
      recordId: link.id,
      details: { actor: "link", shareLinkId: link.id, viewerId },
    });
    return { ok: true, viewerId };
  });
  if (result) return result;
  // Dead: records the refusal (rule `link_dead`) after the rollback.
  await pendingLinkAlive(linkId, db);
  throw new LinkDeadError();
}

/** E03-REQ-27, 36: the candidate list. Event `review.viewed` (link, viewer, count). */
export async function getReviewList(actor: LinkActor | null): Promise<ReviewList> {
  const list = await withLinkAccess<ReviewList>(
    actor,
    {
      action: "review.viewed",
      record: { type: "share_link", id: actor?.shareLinkId ?? null },
      details: (r) => ({ candidateCount: r.candidates.length }),
    },
    (tx, link) => reviewPageTx(tx, link),
  );
  if (!list) throw new LinkDeadError();
  return list;
}

/**
 * E03-REQ-27, 28, 36: one candidate's name, role title, writeup and
 * documents; null (with a `not_on_link` refusal) when the application is not
 * shown on the link. Event `review.candidate_viewed` on the application.
 */
export async function getReviewCandidate(actor: LinkActor | null, rawApplicationId: string): Promise<ReviewCandidate | null> {
  const applicationId = reviewId(rawApplicationId);
  if (!applicationId) return null;
  return withLinkAccess<ReviewCandidate>(
    actor,
    {
      action: "review.candidate_viewed",
      record: { type: "application", id: applicationId },
      applicationId,
      details: (c) => ({ applicationId: c.applicationId, documentCount: c.documents.length, hasWriteup: c.writeup !== null }),
    },
    (tx, link) => reviewCandidateTx(tx, link, applicationId),
  );
}
