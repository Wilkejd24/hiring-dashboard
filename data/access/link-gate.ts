/** The gate for share link holders: the link and the viewer are read again on every request. */

import { recordAuditEvent, type DbOrTx } from "@/data/core/audit";
import { linkStateTx, applicationOnLinkTx, touchViewerTx, type LinkState } from "@/data/hiring/share-link-review";
import { getDb, type Db, type Tx } from "@/data/platform/db";
import type { LinkActor } from "./actors";

/**
 * Thrown by `withLinkAccess` when the share link is revoked, its role is
 * Filled or Closed, or the viewer is not on it (INV-2). The refusal is
 * already recorded. Pages show "This link no longer works" for it, the same
 * page as an unknown link (E03-REQ-22).
 */
export class LinkDeadError extends Error {
  readonly code = "link_dead";
  constructor() {
    super("This link no longer works.");
    this.name = "LinkDeadError";
  }
}

export function isLinkDead(error: unknown): error is LinkDeadError {
  return error instanceof LinkDeadError;
}

export type LinkAccessRequest<T> = {
  /** Audit event name, `noun.verb`. */
  action: string;
  record: { type: string; id?: string | null | ((result: NonNullable<T>) => string | null) };
  /** The application the request is about; it must be shown on the link (E03-REQ-28, T6). */
  applicationId?: string;
  /** Extra ids for the allowed event. Never a token, label, name or text (AD-4). */
  details?: Record<string, unknown> | ((result: NonNullable<T>) => Record<string, unknown>);
  /** Take `FOR SHARE` on the link row (write paths, T17). */
  lock?: boolean;
};

/** Writes a link holder's `refused` event: no user, the link and viewer ids, the rule. */
async function recordLinkRefusal(db: DbOrTx, actor: LinkActor, request: Pick<LinkAccessRequest<never>, "action" | "applicationId"> & { record: { type: string; id?: unknown } }, rule: "link_dead" | "not_on_link") {
  await recordAuditEvent(db, {
    actorUserId: null,
    action: request.action,
    outcome: "refused",
    recordType: request.record.type,
    recordId: typeof request.record.id === "string" ? request.record.id : null,
    details: {
      actor: "link",
      shareLinkId: actor.shareLinkId,
      viewerId: actor.viewerId,
      rule,
      ...(request.applicationId ? { applicationId: request.applicationId } : {}),
    },
  });
}

const LINK_DEAD = Symbol("link dead");

/**
 * The link holders' gate (AD-25, INV-1, INV-2, INV-9). In one transaction:
 * re-reads the share link and its role (`FOR SHARE` when `lock`), and
 * the viewer on it.
 *
 * - No actor: LinkDeadError, nothing recorded (nothing proves which link).
 * - Dead (revoked, role Filled or Closed, viewer not on the link): after the
 *   rollback, a `refused` event with rule `link_dead`, then LinkDeadError.
 * - `applicationId` not shown on the link (not picked, Declined or Withdrew),
 *   or `run` returning null: a `refused` event with rule `not_on_link` and
 *   null, the same "not found" as an unknown id (T6).
 * - Allowed: `run`'s result, the viewer's last open updated and an `allowed`
 *   event with no user and `{actor: "link", shareLinkId, viewerId, ...ids}`
 *   in the same transaction.
 */
export async function withLinkAccess<T>(
  actor: LinkActor | null,
  request: LinkAccessRequest<NoInfer<T>>,
  run: (tx: Tx, link: LinkState) => Promise<T | null>,
  db: Db = getDb(),
): Promise<T | null> {
  if (!actor) throw new LinkDeadError();
  let notOnLink = false;
  try {
    const result = await db.transaction(async (tx) => {
      const link = await linkStateTx(tx, actor.shareLinkId, { lock: request.lock });
      if (!link || !link.alive) throw LINK_DEAD;
      if (!(await touchViewerTx(tx, link.id, actor.viewerId))) throw LINK_DEAD;
      if (request.applicationId !== undefined && !(await applicationOnLinkTx(tx, link.id, request.applicationId))) {
        notOnLink = true;
        return null;
      }
      const value = await run(tx, link);
      if (value === null || value === undefined) {
        notOnLink = true;
        return null;
      }
      const { id } = request.record;
      const details = typeof request.details === "function" ? request.details(value as NonNullable<T>) : request.details;
      await recordAuditEvent(tx, {
        actorUserId: null,
        action: request.action,
        outcome: "allowed",
        recordType: request.record.type,
        recordId: typeof id === "function" ? id(value as NonNullable<T>) : (id ?? null),
        details: { ...(details ?? {}), actor: "link", shareLinkId: actor.shareLinkId, viewerId: actor.viewerId },
      });
      return value;
    });
    if (notOnLink) await recordLinkRefusal(db, actor, request, "not_on_link");
    return result;
  } catch (error) {
    if (error !== LINK_DEAD) throw error;
    await recordLinkRefusal(db, actor, request, "link_dead");
    throw new LinkDeadError();
  }
}
