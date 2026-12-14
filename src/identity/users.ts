import { and, asc, eq, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import * as z from "zod";
import { AccessRefusedError, assertAccess, withAccess, type Actor, type Tx } from "@/src/access";
import { fail, ok, type ActionResult } from "@/src/core/result";
import * as schema from "@/src/core/schema";
import { getDb } from "@/src/platform/db";
import { nameFromEmail } from "./first-admin";
import { appRoles, type AppRole } from "./permissions";

/**
 * Users and app roles (E01-REQ-08..10, 13). Every function goes through the
 * data access layer with `user.manage`. Users are never hard-deleted.
 */

export type UserSummary = {
  id: string;
  name: string;
  email: string;
  appRole: AppRole;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
};

const columns = {
  id: schema.user.id,
  name: schema.user.name,
  email: schema.user.email,
  appRole: schema.user.appRole,
  active: schema.user.active,
  createdAt: schema.user.createdAt,
  updatedAt: schema.user.updatedAt,
};

const nameField = z.string().trim().max(120, { error: "Keep the name under 120 characters." });

export const createUserSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email({ error: "Enter a valid email address." })),
  name: nameField.optional(),
  appRole: z.enum(appRoles, { error: "Choose an app role." }),
});

export const updateUserSchema = z.object({
  name: nameField.min(1, { error: "Enter a name." }),
  appRole: z.enum(appRoles, { error: "Choose an app role." }),
});

const userIdSchema = z.uuid();

/** A validation refusal (not a permission refusal): rolls back, writes no event. */
class UserInputError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
  }
}

type ChangeResult<From> = { user: UserSummary; from: From; to?: Record<string, unknown> };

const LAST_ADMIN_MESSAGE =
  "There must always be at least one active admin. Make someone else an admin first.";

function fieldErrors(error: z.ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    fields[key] ??= issue.message;
  }
  return fields;
}

function invalid<T>(error: z.ZodError): ActionResult<T> {
  return fail("invalid_input", "Check the highlighted fields.", fieldErrors(error));
}

function isUniqueViolation(error: unknown): boolean {
  for (let e: unknown = error; e && typeof e === "object"; e = (e as { cause?: unknown }).cause) {
    if ((e as { code?: unknown }).code === "23505") return true;
  }
  return false;
}

function toResult<T>(error: unknown): ActionResult<T> {
  if (error instanceof AccessRefusedError) return fail("forbidden", error.message);
  if (error instanceof UserInputError) return fail(error.code, error.message, error.fields);
  throw error;
}

async function findByEmail(db: Tx | ReturnType<typeof getDb>, email: string) {
  const [found] = await db
    .select({ id: schema.user.id, name: schema.user.name })
    .from(schema.user)
    .where(eq(sql`lower(trim(${schema.user.email}))`, email))
    .limit(1);
  return found ?? null;
}

function duplicate(name: string): UserInputError {
  const message = `That email address already belongs to ${name}.`;
  return new UserInputError("duplicate_email", message, { email: message });
}

/**
 * Locks the active admins in id order, so concurrent role and active changes
 * queue up behind each other (E01-REQ-10). Take this lock before the target's.
 */
async function lockActiveAdmins(tx: Tx): Promise<{ id: string }[]> {
  return tx
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(and(eq(schema.user.appRole, "admin"), eq(schema.user.active, true)))
    .orderBy(asc(schema.user.id))
    .for("update");
}

/** Refuses a change that would leave no active admin. */
function assertKeepsAnActiveAdmin(admins: { id: string }[], targetId: string, after: { appRole: AppRole; active: boolean }) {
  const others = admins.filter((a) => a.id !== targetId).length;
  const stillAdmin = after.appRole === "admin" && after.active;
  if (others === 0 && !stillAdmin) throw new UserInputError("last_admin", LAST_ADMIN_MESSAGE);
}

async function lockUser(tx: Tx, id: string) {
  const [found] = await tx.select(columns).from(schema.user).where(eq(schema.user.id, id)).for("update");
  return found ?? null;
}

/** All users, active first, then by name. Event `user.listed`. */
export async function listUsers(actor: Actor | null): Promise<UserSummary[]> {
  return withAccess(actor, { permission: "user.manage", action: "user.listed", record: { type: "user" } }, (tx) =>
    tx.select(columns).from(schema.user).orderBy(sql`${schema.user.active} desc`, asc(schema.user.name), asc(schema.user.email)),
  );
}

/** One user, or null when the id is unknown (no event then). Event `user.viewed`. */
export async function getUser(actor: Actor | null, id: string): Promise<UserSummary | null> {
  const valid = userIdSchema.safeParse(id).success;
  return withAccess(
    actor,
    { permission: "user.manage", action: "user.viewed", record: { type: "user", id } },
    async (tx) => {
      if (!valid) return null;
      const [found] = await tx.select(columns).from(schema.user).where(eq(schema.user.id, id));
      return found ?? null;
    },
  );
}

/** E01-REQ-08: adds an active user. Event `user.created` on the new user. */
export async function createUser(actor: Actor | null, input: unknown): Promise<ActionResult<UserSummary>> {
  const parsed = createUserSchema.safeParse(input);
  // A refused actor is refused before validation, so the refusal is recorded.
  const permitted = await permissionFirst<UserSummary>(actor, "user.created");
  if (permitted) return permitted;
  if (!parsed.success) return invalid(parsed.error);
  const { email, appRole } = parsed.data;
  const name = parsed.data.name || nameFromEmail(email);

  try {
    const created = await withAccess<UserSummary>(
      actor,
      {
        permission: "user.manage",
        action: "user.created",
        record: { type: "user", id: (u) => u.id },
        details: (u) => ({ email: u.email, name: u.name, appRole: u.appRole }),
      },
      async (tx) => {
        const existing = await findByEmail(tx, email);
        if (existing) throw duplicate(existing.name);
        const now = new Date();
        const [row] = await tx
          .insert(schema.user)
          .values({ id: uuidv7(), email, name, appRole, active: true, emailVerified: false, createdAt: now, updatedAt: now })
          .returning(columns);
        return row;
      },
    );
    return ok(created);
  } catch (error) {
    if (isUniqueViolation(error)) {
      const existing = await findByEmail(getDb(), email);
      return toResult(duplicate(existing?.name ?? "another user"));
    }
    return toResult(error);
  }
}

/**
 * Checks `user.manage` before validating, so a refused attempt is recorded
 * even when its input is also invalid.
 */
async function permissionFirst<T>(actor: Actor | null, action: string, id?: string): Promise<ActionResult<T> | null> {
  try {
    await assertAccess(actor, { permission: "user.manage", action, record: { type: "user", id } });
    return null;
  } catch (error) {
    return toResult(error);
  }
}

/** E01-REQ-09/10: changes name and app role. Event `user.updated` with from/to. */
export async function updateUser(actor: Actor | null, id: string, input: unknown): Promise<ActionResult<UserSummary>> {
  const permitted = await permissionFirst<UserSummary>(actor, "user.updated", id);
  if (permitted) return permitted;
  const parsed = updateUserSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  if (!userIdSchema.safeParse(id).success) return fail("not_found", "That user does not exist.");

  try {
    const result = await withAccess<ChangeResult<Record<string, unknown>> | null>(
      actor,
      {
        permission: "user.manage",
        action: "user.updated",
        record: { type: "user", id },
        details: (r) => ({ from: r.from, to: r.to }),
      },
      async (tx) => {
        const admins = await lockActiveAdmins(tx);
        const before = await lockUser(tx, id);
        if (!before) return null;
        assertKeepsAnActiveAdmin(admins, id, { appRole: parsed.data.appRole, active: before.active });
        const from: Record<string, unknown> = {};
        const to: Record<string, unknown> = {};
        for (const key of ["name", "appRole"] as const) {
          if (before[key] !== parsed.data[key]) {
            from[key] = before[key];
            to[key] = parsed.data[key];
          }
        }
        const [row] = await tx
          .update(schema.user)
          .set({ name: parsed.data.name, appRole: parsed.data.appRole, updatedAt: new Date() })
          .where(eq(schema.user.id, id))
          .returning(columns);
        return { user: row, from, to };
      },
    );
    return result ? ok(result.user) : fail("not_found", "That user does not exist.");
  } catch (error) {
    return toResult(error);
  }
}

/**
 * E01-REQ-09/10: deactivates (and signs out everywhere) or reactivates a user.
 * Events `user.deactivated` / `user.reactivated`.
 */
export async function setUserActive(actor: Actor | null, id: string, active: boolean): Promise<ActionResult<UserSummary>> {
  const action = active ? "user.reactivated" : "user.deactivated";
  const permitted = await permissionFirst<UserSummary>(actor, action, id);
  if (permitted) return permitted;
  if (!userIdSchema.safeParse(id).success) return fail("not_found", "That user does not exist.");

  try {
    const result = await withAccess<ChangeResult<boolean> | null>(
      actor,
      {
        permission: "user.manage",
        action,
        record: { type: "user", id },
        details: (r) => ({ from: { active: r.from }, to: { active } }),
      },
      async (tx) => {
        const admins = await lockActiveAdmins(tx);
        const before = await lockUser(tx, id);
        if (!before) return null;
        assertKeepsAnActiveAdmin(admins, id, { appRole: before.appRole, active });
        const [row] = await tx
          .update(schema.user)
          .set({ active, updatedAt: new Date() })
          .where(eq(schema.user.id, id))
          .returning(columns);
        // Their next request goes to sign-in.
        if (!active) await tx.delete(schema.session).where(eq(schema.session.userId, id));
        return { user: row, from: before.active };
      },
    );
    return result ? ok(result.user) : fail("not_found", "That user does not exist.");
  } catch (error) {
    return toResult(error);
  }
}
