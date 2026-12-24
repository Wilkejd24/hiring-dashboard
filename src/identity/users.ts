import { emailSchema } from "@/src/core/email";
import { and, asc, eq, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import * as z from "zod";
import * as schema from "@/src/core/schema";
import { fieldErrors, isUniqueViolation, NotPermittedError } from "@/src/core/errors";
import type { Db, Tx } from "@/src/platform/db";
import { nameFromEmail } from "./first-admin";
import { appRoles, can, communicationsLevels, onboardingLevels, raises, receiptsLevels, settledAccess, type Access, type FullAccess } from "./permissions";
import { accessColumns, whoCan } from "./who-can";

/**
 * User operations (E01-REQ-08..10, 13). Each takes an open transaction and
 * checks no permission: callers reach them through `src/access/users.ts`,
 * which wraps them in the data access layer. Identity never imports Access
 * (dependencies point down). Users are never hard-deleted.
 */

export type UserSummary = {
  id: string;
  name: string;
  email: string;
  active: boolean;
  /** The older switch; `settledAccess` and every save set it from the level (story 19.22). */
  communicationsAccess: boolean;
  createdAt: Date;
  updatedAt: Date;
} & FullAccess;

const columns = {
  id: schema.user.id,
  name: schema.user.name,
  email: schema.user.email,
  active: schema.user.active,
  ...accessColumns,
  createdAt: schema.user.createdAt,
  updatedAt: schema.user.updatedAt,
};

const nameField = z.string().trim().max(120, { error: "Keep the name under 120 characters." });

const choose = { error: "Choose what this person can use." };
export const accessSchema = z.strictObject(
  {
    appRole: z.enum(appRoles, choose),
    onboardingLevel: z.enum(onboardingLevels, choose),
    receiptsLevel: z.enum(receiptsLevels, choose),
    communicationsLevel: z.enum(communicationsLevels, choose),
    financeAccess: z.boolean(choose),
  },
  choose,
);

export const createUserSchema = z.object({
  email: emailSchema,
  name: nameField.optional(),
  access: accessSchema,
});

/** A new name, new access, or both. Access always comes whole, so no part of it is ever left as it happened to be. */
export const updateUserSchema = z.object({
  name: nameField.min(1, { error: "Enter a name." }).optional(),
  access: accessSchema.optional(),
  /** The access the page showed. When someone else changed it since, nothing is saved. */
  was: accessSchema.optional(),
});

export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;

export const userIdSchema = z.uuid();

export { fieldErrors, isUniqueViolation };

/** A validation refusal (not a permission refusal): rolls back, writes no event. */
export class UserInputError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
    this.name = "UserInputError";
  }
}

/** A change and what it changed, for the audit event's details. */
export type UserChange<From> = { user: UserSummary; from: From; to?: Record<string, unknown> };

const LAST_ADMIN_MESSAGE =
  "There must always be at least one active admin. Make someone else an admin first.";

export const OWN_ACCESS_MESSAGE = "You can’t give yourself more access. Ask another admin.";

export const ACCESS_CHANGED_MESSAGE = "Someone else changed what they can use since you opened this page. Reload it to see how it is now.";

/** The columns someone's access is kept in. */
const stored = (access: FullAccess) => {
  const settled = settledAccess(access);
  return { ...settled, communicationsAccess: settled.communicationsLevel === "manage" };
};

/** The user with this email (any case, surrounding spaces), or null. */
export async function findUserByEmail(db: Tx | Db, email: string): Promise<{ id: string; name: string } | null> {
  const [found] = await db
    .select({ id: schema.user.id, name: schema.user.name })
    .from(schema.user)
    .where(eq(sql`lower(trim(${schema.user.email}))`, email.trim().toLowerCase()))
    .limit(1);
  return found ?? null;
}

/** E01-REQ-08: the duplicate-email refusal, naming who already has it. */
export function duplicateEmail(name: string): UserInputError {
  const message = `That email address already belongs to ${name}.`;
  return new UserInputError("duplicate_email", message, { email: message });
}

/**
 * Locks the active admins in id order, so concurrent access and active changes
 * queue up behind each other (E01-REQ-10). Take this lock before the target's.
 */
async function lockActiveAdmins(tx: Tx): Promise<{ id: string }[]> {
  return tx
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(and(whoCan("user.manage"), eq(schema.user.active, true)))
    .orderBy(asc(schema.user.id))
    // NO KEY UPDATE still conflicts with another admin change (which takes the
    // same lock) but not with the key-share locks that rows referencing a user
    // take (audit events, documents), so unrelated open transactions never block it.
    .for("no key update");
}

/**
 * Story 6.1 (E01-REQ-11): refuses the change when the acting admin is not
 * among the active admins just locked. `lockActiveAdmins` waits out an
 * in-flight demotion or deactivation of the actor and re-checks its WHERE
 * clause, so an admin demoted while their change waited is caught here. It
 * runs before the change itself, so an admin's own demotion still passes.
 * Takes no new lock: the lock order stays admins (id order), then the target.
 */
function assertActorStillAdmin(admins: { id: string }[], actorUserId: string) {
  if (!admins.some((a) => a.id === actorUserId)) {
    throw new NotPermittedError("actor_not_admin", "You do not have permission to do that.");
  }
}

/** Refuses a change that would leave no active admin. */
function assertKeepsAnActiveAdmin(admins: { id: string }[], targetId: string, after: { access: Access; active: boolean }) {
  const others = admins.filter((a) => a.id !== targetId).length;
  const stillAdmin = can(after.access, "user.manage") && after.active;
  if (others === 0 && !stillAdmin) throw new UserInputError("last_admin", LAST_ADMIN_MESSAGE);
}

async function lockUser(tx: Tx, id: string) {
  const [found] = await tx.select(columns).from(schema.user).where(eq(schema.user.id, id)).for("update");
  return found ?? null;
}

/**
 * The actor's current access and active flag, read inside the caller's
 * transaction (retro A6). A plain read with no lock: `lockActiveAdmins` takes
 * `FOR UPDATE` later in the same transaction, and a share lock here first
 * would let two admins deadlock. Null when the user row is gone.
 */
export async function getActorStateTx(tx: Tx, userId: string): Promise<(FullAccess & { active: boolean; communicationsAccess: boolean }) | null> {
  if (!userIdSchema.safeParse(userId).success) return null;
  const [found] = await tx
    .select({ active: schema.user.active, ...accessColumns })
    .from(schema.user)
    .where(eq(schema.user.id, userId));
  return found ?? null;
}

/** All users, active first, then by name. */
export async function listUsersTx(tx: Tx): Promise<UserSummary[]> {
  return tx
    .select(columns)
    .from(schema.user)
    .orderBy(sql`${schema.user.active} desc`, asc(schema.user.name), asc(schema.user.email));
}

/** One user, or null when the id is unknown or not a UUID. */
export async function getUserTx(tx: Tx, id: string): Promise<UserSummary | null> {
  if (!userIdSchema.safeParse(id).success) return null;
  const [found] = await tx.select(columns).from(schema.user).where(eq(schema.user.id, id));
  return found ?? null;
}

/**
 * E01-REQ-08: adds an active user. Throws UserInputError when the email
 * already belongs to someone. `input` must already be validated.
 */
export async function createUserTx(tx: Tx, actorUserId: string, input: CreateUserInput): Promise<UserSummary> {
  assertActorStillAdmin(await lockActiveAdmins(tx), actorUserId);
  const { email } = input;
  const name = input.name || nameFromEmail(email);
  const existing = await findUserByEmail(tx, email);
  if (existing) throw duplicateEmail(existing.name);
  const now = new Date();
  const [row] = await tx
    .insert(schema.user)
    .values({ id: uuidv7(), email, name, ...stored(input.access), active: true, emailVerified: false, createdAt: now, updatedAt: now })
    .returning(columns);
  return row;
}

export type UpdateResult =
  | { changed: true; user: UserSummary; from: Record<string, unknown>; to: Record<string, unknown> }
  | { changed: false; user: UserSummary };

/**
 * E01-REQ-09/10, story 19.22: changes name and access. Null when the user is unknown.
 * Saving what is already there changes nothing (`changed: false`).
 * Throws UserInputError `last_admin` when no active admin would remain, and NotPermittedError when someone gives
 * themselves more than they have.
 */
export async function updateUserTx(tx: Tx, actorUserId: string, id: string, input: UpdateUserInput): Promise<UpdateResult | null> {
  if (!userIdSchema.safeParse(id).success) return null;
  const admins = await lockActiveAdmins(tx);
  assertActorStillAdmin(admins, actorUserId);
  const before = await lockUser(tx, id);
  if (!before) return null;
  if (input.was && (Object.entries(settledAccess(input.was)) as [keyof FullAccess, unknown][]).some(([key, value]) => settledAccess(before)[key] !== value)) {
    throw new UserInputError("conflict", ACCESS_CHANGED_MESSAGE);
  }
  const from: Record<string, unknown> = {};
  const to: Record<string, unknown> = {};
  const set = { ...(input.name === undefined ? {} : { name: input.name }), ...(input.access ? stored(input.access) : {}) };
  for (const key of Object.keys(set) as (keyof typeof set)[]) {
    if (before[key] !== set[key]) {
      from[key] = before[key];
      to[key] = set[key];
    }
  }
  if (Object.keys(to).length === 0) return { changed: false, user: before };
  if (input.access) {
    if (id === actorUserId && raises(before, settledAccess(input.access))) throw new NotPermittedError("own_access", OWN_ACCESS_MESSAGE);
    assertKeepsAnActiveAdmin(admins, id, { access: input.access, active: before.active });
  }
  const [row] = await tx
    .update(schema.user)
    .set({ ...set, updatedAt: new Date() })
    .where(eq(schema.user.id, id))
    .returning(columns);
  return { changed: true, user: row, from, to };
}

/**
 * Deletes unused sign-in links sent to this address (retro A8). Better Auth's
 * magic-link plugin stores each as identifier `magic-link:<hashed token>` and
 * value JSON `{ email, name, ... }`. The CASE keeps the JSON cast to those rows.
 */
async function deletePendingSignInLinks(tx: Tx, email: string): Promise<void> {
  await tx
    .delete(schema.verification)
    .where(
      sql`CASE WHEN ${schema.verification.identifier} LIKE 'magic-link:%'
        THEN lower(${schema.verification.value}::jsonb->>'email') = lower(${email})
        ELSE false END`,
    );
}

export type SetActiveResult =
  | { changed: true; user: UserSummary; from: boolean }
  | { changed: false; user: UserSummary };

/**
 * E01-REQ-09/10: deactivates (and deletes every session, so their next
 * request goes to sign-in, and every pending sign-in link, so an old link
 * stays dead after a reactivation) or reactivates a user. Null when unknown.
 * Setting the state the user already has changes nothing (`changed: false`).
 * Throws UserInputError `last_admin` when no active admin would remain.
 */
export async function setUserActiveTx(tx: Tx, actorUserId: string, id: string, active: boolean): Promise<SetActiveResult | null> {
  if (!userIdSchema.safeParse(id).success) return null;
  const admins = await lockActiveAdmins(tx);
  assertActorStillAdmin(admins, actorUserId);
  const before = await lockUser(tx, id);
  if (!before) return null;
  if (before.active === active) return { changed: false, user: before };
  assertKeepsAnActiveAdmin(admins, id, { access: before, active });
  const [row] = await tx
    .update(schema.user)
    .set({ active, updatedAt: new Date() })
    .where(eq(schema.user.id, id))
    .returning(columns);
  if (!active) {
    await tx.delete(schema.session).where(eq(schema.session.userId, id));
    await deletePendingSignInLinks(tx, row.email);
  }
  return { changed: true, user: row, from: before.active };
}
