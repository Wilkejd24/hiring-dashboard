import { auditRow, recordAuditEvent, recordAuditRows, type AuditEventInput, type DbOrTx } from "@/src/core/audit";
import { NotPermittedError } from "@/src/core/errors";
import type { AppRole } from "@/src/core/schema";
import { linkStateTx, applicationOnLinkTx, touchViewerTx, type LinkState } from "@/src/hiring/share-links";
import { can, type Permission } from "@/src/identity/permissions";
import { getActorStateTx } from "@/src/identity/users";
import type { StaffSession } from "@/src/identity/session";
import { getDb, inTurn, readsBeside, type Db, type ReadTogether, type Tx } from "@/src/platform/db";
import { isRecordAllowed, LIMITED_MESSAGE, LIMITED_RULE, limitedRefusal } from "./role-limit";

/**
 * The data access layer (AD-4): the one gate for protected data. Every call
 * checks the actor's permission, records refusals, runs the read or change,
 * and records it in the same transaction (INV-1, INV-9).
 */

/** A signed-in staff user. Built fresh on every request from the user row (E01-REQ-09). */
export type UserActor = {
  kind: "user";
  userId: string;
  name: string;
  email: string;
  appRole: AppRole;
  /** Left out means off (story 21.1). */
  financeAccess?: boolean;
  /** Left out means off (story 22.1). */
  communicationsAccess?: boolean;
};

/**
 * A job with no signed-in user (AD-17): text extraction, E04's automatic
 * sends through Comms (E05 AD-25), E06's daily purge (story 6.7). It holds
 * no permission, so `withAccess` refuses it; its events are written by
 * `recordSystemEvent` with no user and `details.actor: "system"`.
 */
export type SystemActor = { kind: "system"; job: "text_extraction" | "comms" | "intake_prune" | "applicant_link" | "purge" | "onboarding_reminders" | "posts_write" };

/**
 * Someone not signed in using the public application form (AD-E4-1). It
 * holds no permission, so `withAccess` refuses it; its events are written by
 * `withPublicIntake` (src/access/public.ts) with no user and `details.actor: "public"`.
 */
export type PublicActor = { kind: "public" };

/**
 * An applicant holding a working personal link (AD-E4-1, AD-E4-2), scoped to
 * that one application: every applicant read takes `applicationId` from here,
 * never from the request (INV-8). It holds no permission, so `withAccess`
 * refuses it; its events are written by `withApplicantAccess`
 * (src/access/applicant.ts) with no user and `details.actor: "applicant"`.
 */
export type ApplicantActor = { kind: "applicant"; applicationId: string; linkId: string };

/**
 * A share link holder (story 3.3, AD-25): someone not signed in who opened a
 * share link and gave a name. Built only from a verified viewer cookie. It
 * holds no permission, so `withAccess` refuses it; it acts only through
 * `withLinkAccess`, which re-reads the link on every request.
 */
export type LinkActor = { kind: "link"; shareLinkId: string; viewerId: string };

/** Who is acting. */
export type Actor = UserActor | SystemActor | PublicActor | ApplicantActor | LinkActor;

export const TEXT_EXTRACTION_ACTOR: SystemActor = { kind: "system", job: "text_extraction" };
export const INTAKE_PRUNE_ACTOR: SystemActor = { kind: "system", job: "intake_prune" };
export const PUBLIC_ACTOR: PublicActor = { kind: "public" };
/** Story 4.2: the emails that carry a personal link (link again, step sends, the acknowledgment of story 4.5) through Comms. */
export const APPLICANT_LINK_ACTOR: SystemActor = { kind: "system", job: "applicant_link" };
/** E04's automatic sends through Comms (`queueSystemMessageTx`). */
export const COMMS_ACTOR: SystemActor = { kind: "system", job: "comms" };
/** The 15-minute tick's writing of job posts (src/access/role-posts.ts). */
export const POSTS_WRITE_ACTOR: SystemActor = { kind: "system", job: "posts_write" };
/** Story 6.7: the daily purge (E06-REQ-11..15a). */
export const RETENTION_JOB_ACTOR: SystemActor = { kind: "system", job: "purge" };

export type { DbOrTx, Tx };

export function actorFromSession(session: StaffSession): UserActor {
  return {
    kind: "user",
    userId: session.userId,
    name: session.name,
    email: session.email,
    appRole: session.appRole,
    financeAccess: session.financeAccess,
    communicationsAccess: session.communicationsAccess,
  };
}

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

/** Reads the actor's row in the transaction; throws STALE_ACTOR if it no longer allows `permission`. */
async function assertActorStillAllowed(tx: Tx, userId: string, permission: Permission): Promise<void> {
  const state = await getActorStateTx(tx, userId);
  if (!state?.active || !can(state, permission)) throw STALE_ACTOR;
}

/**
 * Runs `run` only when `actor` (a user: system and public actors are refused) has
 * `permission`. `run` receives the transaction and the allowed user.
 *
 * - Refused: writes a `refused` event, throws AccessRefusedError; `run` never runs.
 * - Inside the transaction, before `run`, the actor's row is read again: a
 *   demotion or deactivation committed since the request began refuses the
 *   same way (retro A6). That refusal's event is written after the rollback.
 *   The read takes no lock; a demotion that commits while a user change waits
 *   on the admins' lock is caught by that change itself (story 6.1,
 *   `assertActorStillAdmin` in src/identity/users.ts), as a NotPermittedError.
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
  through: Through = getDb(),
): Promise<T> {
  return through instanceof OneTransaction ? through.take(actor, request, run, true) : gate(actor, request, run, true, through);
}

/**
 * For the menu's numbers (story 19.8) and nothing else: the same gate as `withAccess`, but an allowed count writes no
 * event. The menu asks on every page view, and a line per module each time would bury the reads that matter. It can
 * only give back a number, so no record, name or id can be read this way; the page a number leads to records its read
 * as ever. Refusals are recorded as ever. Only src/access/ may call it (tests/integration/menu-counts.test.ts).
 * Its reads take their turn on one connection, so a menu read stays small.
 */
export async function withCountAccess<T extends number | Record<string, number>>(
  actor: Actor | null,
  request: { permission: Permission; action: string; record: { type: string } },
  run: (tx: Tx, actor: UserActor, read: ReadTogether) => Promise<T>,
  through: Through = getDb(),
): Promise<T> {
  return through instanceof OneTransaction ? through.take(actor, request, run, false) : gate(actor, request, run, false, through);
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
      await assertActorStillAllowed(tx, allowed.userId, request.permission);
      const result = await run(tx, allowed, record ? readsBeside(db, tx) : inTurn(tx));
      if (!record || result === null || result === undefined) return result;
      await recordAuditEvent(tx, await allowedEvent(tx, allowed, request, result));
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

/** The `allowed` event for what `run` gave back. An id known only from the result is checked here (./role-limit). */
async function allowedEvent<T>(tx: Tx, allowed: UserActor, request: AccessRequest<T>, result: NonNullable<T>): Promise<AuditEventInput> {
  const { id } = request.record;
  const recordId = typeof id === "function" ? id(result) : (id ?? null);
  // An id known only now (a new or looked-up record) is checked here, so a refusal rolls the change back.
  if (typeof id === "function") {
    const made = { ...request, record: { type: request.record.type, id: recordId } };
    if (!(await isRecordAllowed(tx, allowed, made))) throw limitedRefusal();
  }
  const details = typeof request.details === "function" ? request.details(result) : request.details;
  return {
    actorUserId: allowed.userId,
    action: request.allowedAction ? request.allowedAction(result) : request.action,
    outcome: "allowed",
    recordType: request.record.type,
    recordId,
    details: details ?? {},
  };
}

/** What a read is made through: the database, or a transaction a module's reads share (`inOneTransaction`). */
export type Through = Db | OneTransaction;

/**
 * Story 19.12: one transaction for one module's reads on a page. Each read passes the same checks as alone, in turn on
 * the one connection, and gets the same `allowed` row; the actor's row is read once for all of them, and the rows are
 * written together before the commit. **Reads only**: a domain refusal here rolls nothing back.
 */
class OneTransaction {
  private turns: Promise<unknown> = Promise.resolve();
  private states = new Map<string, ReturnType<typeof getActorStateTx>>();
  readonly rows: ReturnType<typeof auditRow>[] = [];
  /** Set when a read failed for any reason but a refusal: the transaction can no longer be trusted. */
  broken: { error: unknown } | null = null;

  constructor(
    private readonly tx: Tx,
    private readonly refusals: ((db: Db) => Promise<void>)[],
  ) {}

  take<T>(actor: Actor | null, request: AccessRequest<T>, run: (tx: Tx, actor: UserActor, read: ReadTogether) => Promise<T>, record: boolean): Promise<T> {
    const turn = this.turns.then(() => this.one(actor, request, run, record));
    this.turns = turn.catch(() => {});
    return turn;
  }

  /** Every read asked for so far has finished, one way or the other. */
  async settled(): Promise<void> {
    await this.turns;
  }

  private async one<T>(actor: Actor | null, request: AccessRequest<T>, run: (tx: Tx, actor: UserActor, read: ReadTogether) => Promise<T>, record: boolean): Promise<T> {
    if (this.broken) throw this.broken.error;
    // Written once the transaction is over, so a refusal stays whatever becomes of it.
    const refused = (rule?: string, message?: string) => {
      this.refusals.push((db) => recordRefusal(db, actor, request, rule));
      return new AccessRefusedError(request.permission, request.action, rule, message);
    };
    try {
      if (actor?.kind !== "user" || !can(actor, request.permission)) throw refused();
      if (!(await isRecordAllowed(this.tx, actor, request))) throw refused(LIMITED_RULE, LIMITED_MESSAGE);
      let state = this.states.get(actor.userId);
      if (!state) this.states.set(actor.userId, (state = getActorStateTx(this.tx, actor.userId)));
      const now = await state;
      if (!now?.active || !can(now, request.permission)) throw refused();
      const result = await run(this.tx, actor, inTurn(this.tx));
      if (record && result !== null && result !== undefined) this.rows.push(auditRow(await allowedEvent(this.tx, actor, request, result)));
      return result;
    } catch (error) {
      if (error instanceof AccessRefusedError) throw error;
      if (error instanceof NotPermittedError) throw refused(error.rule, error.message);
      this.broken = { error };
      throw error;
    }
  }
}
export type { OneTransaction };

/**
 * Runs `run`'s reads in one transaction: pass `one` to each as what it reads through. Nothing read is given back unless
 * its rows are committed. A refused read leaves the others standing; any other failure rolls the lot back.
 */
export async function inOneTransaction<T>(run: (one: OneTransaction) => Promise<T>, db: Db = getDb()): Promise<T> {
  const refusals: ((db: Db) => Promise<void>)[] = [];
  try {
    const outcome = await db.transaction(async (tx) => {
      const one = new OneTransaction(tx, refusals);
      const done = await run(one).then(
        (value) => ({ ok: true as const, value }),
        (error: unknown) => ({ ok: false as const, error }),
      );
      await one.settled();
      if (one.broken) throw one.broken.error;
      // A refusal reported by one read still keeps the rows of the others, as reads alone would.
      if (!done.ok && !isAccessRefused(done.error)) throw done.error;
      await recordAuditRows(tx, one.rows);
      return done;
    });
    if (!outcome.ok) throw outcome.error;
    return outcome.value;
  } finally {
    for (const write of refusals) await write(db);
  }
}

/**
 * Records one allowed event for a system job (AD-17, INV-9): no user,
 * `details.actor: "system"`. Details hold only ids, enum values and counts
 * (AD-15). Written in the caller's transaction, beside the change it records.
 */
export async function recordSystemEvent(
  tx: Tx,
  actor: SystemActor,
  event: { action: string; record: { type: string; id: string | null }; details?: Record<string, unknown> },
): Promise<void> {
  await recordAuditEvent(tx, {
    actorUserId: null,
    action: event.action,
    outcome: "allowed",
    recordType: event.record.type,
    recordId: event.record.id,
    details: { ...(event.details ?? {}), actor: actor.kind },
  });
}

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
