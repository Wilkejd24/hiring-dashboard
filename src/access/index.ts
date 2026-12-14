import { recordAuditEvent, type DbOrTx } from "@/src/core/audit";
import type { AppRole } from "@/src/core/schema";
import { can, type Permission } from "@/src/identity/permissions";
import type { StaffSession } from "@/src/identity/session";
import { getDb, type Db } from "@/src/platform/db";

/**
 * The data access layer (AD-4): the one gate for protected data. Every call
 * checks the actor's permission, records refusals, runs the read or change,
 * and records it in the same transaction (INV-1, INV-9).
 */

/** Who is acting. Built fresh on every request from the user row (E01-REQ-09). */
export type Actor = {
  kind: "user";
  userId: string;
  name: string;
  email: string;
  appRole: AppRole;
};

export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type { DbOrTx };

export function actorFromSession(session: StaffSession): Actor {
  return {
    kind: "user",
    userId: session.userId,
    name: session.name,
    email: session.email,
    appRole: session.appRole,
  };
}

/** Thrown when the actor lacks the permission. The refusal is already recorded. */
export class AccessRefusedError extends Error {
  readonly code = "forbidden";
  constructor(
    readonly permission: Permission,
    readonly action: string,
  ) {
    super("You do not have permission to do that.");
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
  record: {
    type: string;
    /** The record id, or a function of the result (for creates). */
    id?: string | null | ((result: NonNullable<T>) => string | null);
  };
  /** Extra details for the allowed event, for example a change's from/to. */
  details?: Record<string, unknown> | ((result: NonNullable<T>) => Record<string, unknown>);
};

/**
 * Runs `run` only when `actor` has `permission`.
 *
 * - Refused: writes a `refused` event, throws AccessRefusedError; `run` never runs.
 * - Allowed: runs `run` in a transaction and writes the `allowed` event in the
 *   same transaction, so a change is never kept without its record.
 * - `run` returning null or undefined means nothing was found: no event.
 * - `run` throwing rolls everything back, including the event.
 */
/**
 * Checks the permission only. Refused: writes a `refused` event and throws
 * AccessRefusedError. Allowed: writes nothing (the caller's `withAccess` will).
 */
export async function assertAccess(
  actor: Actor | null,
  request: Pick<AccessRequest<unknown>, "permission" | "action"> & { record: { type: string; id?: unknown } },
  db: Db = getDb(),
): Promise<Actor> {
  if (actor && can(actor.appRole, request.permission)) return actor;
  const id = typeof request.record.id === "string" ? request.record.id : null;
  await recordAuditEvent(db, {
    actorUserId: actor?.userId ?? null,
    action: request.action,
    outcome: "refused",
    recordType: request.record.type,
    recordId: id,
    details: { permission: request.permission },
  });
  throw new AccessRefusedError(request.permission, request.action);
}

export async function withAccess<T>(
  actor: Actor | null,
  request: AccessRequest<NoInfer<T>>,
  run: (tx: Tx) => Promise<T>,
  db: Db = getDb(),
): Promise<T> {
  const allowed = await assertAccess(actor, request, db);

  return db.transaction(async (tx) => {
    const result = await run(tx);
    if (result === null || result === undefined) return result;
    const { id } = request.record;
    const details = typeof request.details === "function" ? request.details(result) : request.details;
    await recordAuditEvent(tx, {
      actorUserId: allowed.userId,
      action: request.action,
      outcome: "allowed",
      recordType: request.record.type,
      recordId: typeof id === "function" ? id(result) : (id ?? null),
      details: details ?? {},
    });
    return result;
  });
}
