/** The gate for signed-in staff: check the permission, record a refusal, run the work and record it in one transaction. */

import { recordAuditEvent, type DbOrTx } from "@/data/core/audit";
import { NotPermittedError } from "@/data/core/errors";
import { can, type Permission } from "@/data/identity/permissions";
import { getActorStateTx } from "@/data/identity/users";
import { getDb, inTurn, readsBeside, type Db, type ReadTogether, type Tx } from "@/data/platform/db";
import { isRecordAllowed, LIMITED_MESSAGE, LIMITED_RULE, limitedRefusal } from "./role-limit";
import type { UserActor, Actor } from "./actors";

/**
 * Thrown when the actor lacks the permission, or a domain rule refused them
 * (AD-20). The refusal is already recorded. `rule` and `domainMessage` are set
 * for a domain refusal: the message is safe to show (it names no record).
 */
export class AccessRefusedError extends Error {
  readonly code = "forbidden";
  constructor(
    readonly permission: Permission,
    readonly action: string,
    readonly rule?: string,
    readonly domainMessage?: string,
  ) {
    super(domainMessage ?? "You do not have permission to do that.");
    this.name = "AccessRefusedError";
  }
}

export function isAccessRefused(error: unknown): error is AccessRefusedError {
  return error instanceof AccessRefusedError;
}

export type AccessRequest<T> = {
  permission: Permission;
  /** Audit event name, `noun.verb`. */
  action: string;
  /**
   * The allowed event's name when it depends on the result (a vote that turns
   * out to be a correction). Refusals always use `action`.
   */
  allowedAction?: (result: NonNullable<T>) => string;
  record: {
    type: string;
    /** The record id, or a function of the result (for creates). */
    id?: string | null | ((result: NonNullable<T>) => string | null);
  };
  /** Extra details for the allowed event, for example a change's from/to. */
  details?: Record<string, unknown> | ((result: NonNullable<T>) => Record<string, unknown>);
};

/** Writes the `refused` event for a request. */
async function recordRefusal(
  db: DbOrTx,
  actor: Actor | null,
  request: Pick<AccessRequest<unknown>, "permission" | "action"> & { record: { type: string; id?: unknown } },
  rule?: string,
) {
  const id = typeof request.record.id === "string" ? request.record.id : null;
  const details: Record<string, unknown> = { permission: request.permission };
  if (rule) details.rule = rule;
  if (actor && actor.kind !== "user") details.actor = actor.kind;
  if (actor?.kind === "link") {
    details.shareLinkId = actor.shareLinkId;
    details.viewerId = actor.viewerId;
  }
  await recordAuditEvent(db, {
    actorUserId: actor?.kind === "user" ? actor.userId : null,
    action: request.action,
    outcome: "refused",
    recordType: request.record.type,
    recordId: id,
    details,
  });
}

/**
 * Checks the permission only, against the actor as built at the start of the
 * request (no re-read of the user row; only `withAccess` re-checks inside its
 * transaction). Refused: writes a `refused` event and throws
 * AccessRefusedError. Allowed: writes nothing (the caller's `withAccess` will).
 * Only users hold permissions: a system or public actor is always refused.
 * A record in a limited role the actor is not on is refused too (./role-limit).
 */
export async function assertAccess(
  actor: Actor | null,
  request: Pick<AccessRequest<unknown>, "permission" | "action"> & { record: { type: string; id?: unknown } },
  db: Db = getDb(),
): Promise<UserActor> {
  if (actor?.kind === "user" && can(actor, request.permission)) {
    if (await isRecordAllowed(db, actor, request)) return actor;
    await recordRefusal(db, actor, request, LIMITED_RULE);
    throw new AccessRefusedError(request.permission, request.action, LIMITED_RULE, LIMITED_MESSAGE);
  }
  await recordRefusal(db, actor, request);
  throw new AccessRefusedError(request.permission, request.action);
}

/** Thrown inside `withAccess`'s transaction when the actor's row no longer allows the request. */
const STALE_ACTOR = Symbol("stale actor");

/** The actor with their access as it is now, read in the transaction; throws STALE_ACTOR if it no longer allows `permission`. */
async function actorNowTx(tx: Tx, actor: UserActor, permission: Permission): Promise<UserActor> {
  const state = await getActorStateTx(tx, actor.userId);
  if (!state?.active || !can(state, permission)) throw STALE_ACTOR;
  const { active: _, ...access } = state;
  return { ...actor, ...access };
}

/**
 * Runs `run` only when `actor` (a user: system and public actors are refused) has
 * `permission`. `run` receives the transaction and the allowed user, with their access as it is now.
 *
 * - Refused: writes a `refused` event, throws AccessRefusedError; `run` never runs.
 * - Inside the transaction, before `run`, the actor's row is read again: a
 *   demotion or deactivation committed since the request began refuses the
 *   same way (retro A6). That refusal's event is written after the rollback.
 *   The read takes no lock; a demotion that commits while a user change waits
 *   on the admins' lock is caught by that change itself (story 6.1,
 *   `assertActorStillAdmin` in data/identity/users.ts), as a NotPermittedError.
 *   Other changes are not covered: an actor demoted while their change waits
 *   on some other row lock (for example a candidate move) still commits.
 * - `run` may also read independent things at once with `read` (platform/db `readsBeside`).
 * - Allowed: runs `run` in a transaction and writes the `allowed` event in the
 *   same transaction, so a change is never kept without its record.
 * - `run` returning null or undefined means nothing was found: no event.
 * - `run` throwing rolls everything back, including the event.
 * - `run` throwing NotPermittedError (a domain rule refused the actor, AD-20):
 *   after the rollback, writes a `refused` event with `{permission, rule}` and
 *   throws AccessRefusedError carrying the domain message.
 */
export async function withAccess<T>(
  actor: Actor | null,
  request: AccessRequest<NoInfer<T>>,
  run: (tx: Tx, actor: UserActor, read: ReadTogether) => Promise<T>,
  db: Db = getDb(),
): Promise<T> {
  return gate(actor, request, run, true, db);
}

/**
 * For the menu's numbers (story 19.8) and nothing else: the same gate as `withAccess`, but an allowed count writes no
 * event. The menu asks on every page view, and a line per module each time would bury the reads that matter. It can
 * only give back a number, so no record, name or id can be read this way; the page a number leads to records its read
 * as ever. Refusals are recorded as ever. Only data/access/ may call it (tests/integration/menu-counts.test.ts).
 * Its reads take their turn on one connection, so a menu read stays small.
 */
export async function withCountAccess<T extends number | Record<string, number>>(
  actor: Actor | null,
  request: { permission: Permission; action: string; record: { type: string } },
  run: (tx: Tx, actor: UserActor, read: ReadTogether) => Promise<T>,
  db: Db = getDb(),
): Promise<T> {
  return gate(actor, request, run, false, db);
}

async function gate<T>(
  actor: Actor | null,
  request: AccessRequest<T>,
  run: (tx: Tx, actor: UserActor, read: ReadTogether) => Promise<T>,
  record: boolean,
  db: Db,
): Promise<T> {
  const allowed = await assertAccess(actor, request, db);

  try {
    return await db.transaction(async (tx) => {
      const now = await actorNowTx(tx, allowed, request.permission);
      const result = await run(tx, now, record ? readsBeside(db, tx) : inTurn(tx));
      if (!record || result === null || result === undefined) return result;
      const { id } = request.record;
      const recordId = typeof id === "function" ? id(result) : (id ?? null);
      // An id known only now (a new or looked-up record) is checked here, so a refusal rolls the change back.
      if (typeof id === "function") {
        const made = { ...request, record: { type: request.record.type, id: recordId } };
        if (!(await isRecordAllowed(tx, now, made))) throw limitedRefusal();
      }
      const details = typeof request.details === "function" ? request.details(result) : request.details;
      await recordAuditEvent(tx, {
        actorUserId: allowed.userId,
        action: request.allowedAction ? request.allowedAction(result) : request.action,
        outcome: "allowed",
        recordType: request.record.type,
        recordId,
        details: details ?? {},
      });
      return result;
    });
  } catch (error) {
    if (error instanceof NotPermittedError) {
      await recordRefusal(db, allowed, request, error.rule);
      throw new AccessRefusedError(request.permission, request.action, error.rule, error.message);
    }
    if (error !== STALE_ACTOR) throw error;
    await recordRefusal(db, allowed, request);
    throw new AccessRefusedError(request.permission, request.action);
  }
}
