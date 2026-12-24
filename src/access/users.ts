import { eq } from "drizzle-orm";
import { calendarConnection } from "@/src/hiring/schema";
import { upcomingInterviewCountTx } from "@/src/hiring/interviews";
import { can, type AppRole } from "@/src/identity/permissions";
import { fail, ok, type ActionResult } from "@/src/core/result";
import {
  createUserSchema,
  createUserTx,
  duplicateEmail,
  fieldErrors,
  findUserByEmail,
  getUserTx,
  isUniqueViolation,
  listUsersTx,
  setCommunicationsAccessTx,
  setFinanceAccessTx,
  setUserActiveTx,
  updateUserSchema,
  updateUserTx,
  userIdSchema,
  UserInputError,
  type UserChange,
  type UserSummary,
} from "@/src/identity/users";
import { getDb } from "@/src/platform/db";
import { AccessRefusedError, assertAccess, withAccess, type Actor } from "./index";

/**
 * Users and app roles through the data access layer (E01-REQ-08..10, 13).
 * Every function needs `user.manage` and records its read or change.
 */

export type { UserSummary };

const NOT_FOUND = "That user does not exist.";

function toResult<T>(error: unknown): ActionResult<T> {
  if (error instanceof AccessRefusedError) return fail("forbidden", error.message);
  if (error instanceof UserInputError) return fail(error.code, error.message, error.fields);
  throw error;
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

/** All users, active first, then by name. Event `user.listed`. */
export async function listUsers(actor: Actor | null): Promise<UserSummary[]> {
  return withAccess(actor, { permission: "user.manage", action: "user.listed", record: { type: "user" } }, listUsersTx);
}

/** One user, or null when the id is unknown (no event then). Event `user.viewed`. */
export async function getUser(actor: Actor | null, id: string): Promise<UserSummary | null> {
  return withAccess(actor, { permission: "user.manage", action: "user.viewed", record: { type: "user", id } }, (tx) =>
    getUserTx(tx, id),
  );
}

/** E01-REQ-08: adds an active user. Event `user.created` on the new user. */
export async function createUser(actor: Actor | null, input: unknown): Promise<ActionResult<UserSummary>> {
  // A refused actor is refused before validation, so the refusal is recorded.
  const permitted = await permissionFirst<UserSummary>(actor, "user.created");
  if (permitted) return permitted;
  const parsed = createUserSchema.safeParse(input);
  if (!parsed.success) return fail("invalid_input", "Check the highlighted fields.", fieldErrors(parsed.error));

  try {
    const created = await withAccess<UserSummary>(
      actor,
      {
        permission: "user.manage",
        action: "user.created",
        record: { type: "user", id: (u) => u.id },
        details: (u) => ({ email: u.email, name: u.name, appRole: u.appRole }),
      },
      (tx, allowed) => createUserTx(tx, allowed.userId, parsed.data),
    );
    return ok(created);
  } catch (error) {
    // Two admins adding the same email at once: the loser gets the same answer.
    if (isUniqueViolation(error)) {
      const existing = await findUserByEmail(getDb(), parsed.data.email);
      return toResult(duplicateEmail(existing?.name ?? "another user"));
    }
    return toResult(error);
  }
}

/** `upcomingInterviews`: set when this change took away hiring access from someone still on interviews ahead. */
export type UpdatedUser = UserSummary & { upcomingInterviews?: number; connectedHiringCalendar?: true };

/**
 * E01-REQ-09/10: changes name and app role. Event `user.updated` with from/to.
 * Saving the same name and app role returns the user unchanged, with no event.
 */
export async function updateUser(actor: Actor | null, id: string, input: unknown): Promise<ActionResult<UpdatedUser>> {
  const permitted = await permissionFirst<UpdatedUser>(actor, "user.updated", id);
  if (permitted) return permitted;
  const parsed = updateUserSchema.safeParse(input);
  if (!parsed.success) return fail("invalid_input", "Check the highlighted fields.", fieldErrors(parsed.error));
  if (!userIdSchema.safeParse(id).success) return fail("not_found", NOT_FOUND);

  try {
    // As in setUserActive: a no-op returns null from `run` (no event) and
    // hands the user back through `unchanged`.
    let unchanged: UserSummary | null = null;
    let upcomingInterviews = 0;
    let connectedHiringCalendar = false;
    const result = await withAccess<UserChange<Record<string, unknown>> | null>(
      actor,
      {
        permission: "user.manage",
        action: "user.updated",
        record: { type: "user", id },
        details: (r) => ({ from: r.from, to: r.to }),
      },
      async (tx, allowed) => {
        const change = await updateUserTx(tx, allowed.userId, id, parsed.data);
        if (!change) return null;
        if (!change.changed) {
          unchanged = change.user;
          return null;
        }
        // Story 19.1: losing hiring access leaves their interviews as they are, and the admin is told so.
        const from = change.from.appRole as AppRole | undefined;
        if (from && can(from, "candidate.view") && !can(change.user.appRole, "candidate.view")) {
          upcomingInterviews = await upcomingInterviewCountTx(tx, id);
          // New interviews go on the connected calendar, which may be their own Google account.
          const [own] = await tx.select({ id: calendarConnection.id }).from(calendarConnection).where(eq(calendarConnection.connectedBy, id)).limit(1);
          connectedHiringCalendar = own !== undefined;
        }
        return { user: change.user, from: change.from, to: change.to };
      },
    );
    if (result) {
      return ok({ ...result.user, ...(upcomingInterviews > 0 ? { upcomingInterviews } : {}), ...(connectedHiringCalendar ? { connectedHiringCalendar: true as const } : {}) });
    }
    return unchanged ? ok(unchanged) : fail("not_found", NOT_FOUND);
  } catch (error) {
    return toResult(error);
  }
}

/**
 * E01-REQ-09/10: deactivates (and signs out everywhere) or reactivates a user.
 * Events `user.deactivated` / `user.reactivated`. Asking for the state the
 * user already has returns them unchanged, with no event. `input` must be a
 * boolean; anything else is `invalid_input` (checked after the permission).
 */
export async function setUserActive(actor: Actor | null, id: string, input: unknown): Promise<ActionResult<UserSummary>> {
  const action = input === true ? "user.reactivated" : "user.deactivated";
  const permitted = await permissionFirst<UserSummary>(actor, action, id);
  if (permitted) return permitted;
  // A missing or odd value is refused, never read as "deactivate" (retro A10).
  if (typeof input !== "boolean") return fail("invalid_input", "Choose whether the user is active.");
  const active = input;
  if (!userIdSchema.safeParse(id).success) return fail("not_found", NOT_FOUND);

  try {
    // `withAccess` records nothing when `run` returns null, so a no-op is
    // returned as null and handed back through `unchanged`.
    let unchanged: UserSummary | null = null;
    const result = await withAccess<UserChange<boolean> | null>(
      actor,
      {
        permission: "user.manage",
        action,
        record: { type: "user", id },
        details: (r) => ({ from: { active: r.from }, to: { active } }),
      },
      async (tx, allowed) => {
        const change = await setUserActiveTx(tx, allowed.userId, id, active);
        if (!change) return null;
        if (!change.changed) {
          unchanged = change.user;
          return null;
        }
        return { user: change.user, from: change.from };
      },
    );
    if (result) return ok(result.user);
    return unchanged ? ok(unchanged) : fail("not_found", NOT_FOUND);
  } catch (error) {
    return toResult(error);
  }
}

/**
 * Story 21.1: finance access, the switch that lets a person see every receipt and trip handed in and mark them paid
 * back. Needs `user.manage`; an admin may switch it on for themselves. Events `user.finance_access_on` /
 * `user.finance_access_off`. Anything but a boolean is `invalid_input`.
 */
export async function setFinanceAccess(actor: Actor | null, id: string, input: unknown): Promise<ActionResult<UserSummary>> {
  const action = input === true ? "user.finance_access_on" : "user.finance_access_off";
  const permitted = await permissionFirst<UserSummary>(actor, action, id);
  if (permitted) return permitted;
  if (typeof input !== "boolean") return fail("invalid_input", "Choose on or off.");
  if (!userIdSchema.safeParse(id).success) return fail("not_found", NOT_FOUND);

  try {
    let unchanged: UserSummary | null = null;
    const result = await withAccess<UserChange<boolean> | null>(
      actor,
      { permission: "user.manage", action, record: { type: "user", id }, details: (r) => ({ from: { financeAccess: r.from }, to: { financeAccess: input } }) },
      async (tx, allowed) => {
        const change = await setFinanceAccessTx(tx, allowed.userId, id, input);
        if (!change) return null;
        if (!change.changed) {
          unchanged = change.user;
          return null;
        }
        return { user: change.user, from: change.from };
      },
    );
    if (result) return ok(result.user);
    return unchanged ? ok(unchanged) : fail("not_found", NOT_FOUND);
  } catch (error) {
    return toResult(error);
  }
}

/**
 * Story 22.1: communications access, the switch that lets a person change the communications plan. Like finance access:
 * needs `user.manage`. Events `user.communications_access_on` / `user.communications_access_off`.
 */
export async function setCommunicationsAccess(actor: Actor | null, id: string, input: unknown): Promise<ActionResult<UserSummary>> {
  const action = input === true ? "user.communications_access_on" : "user.communications_access_off";
  const permitted = await permissionFirst<UserSummary>(actor, action, id);
  if (permitted) return permitted;
  if (typeof input !== "boolean") return fail("invalid_input", "Choose on or off.");
  if (!userIdSchema.safeParse(id).success) return fail("not_found", NOT_FOUND);

  try {
    let unchanged: UserSummary | null = null;
    const result = await withAccess<UserChange<boolean> | null>(
      actor,
      { permission: "user.manage", action, record: { type: "user", id }, details: (r) => ({ from: { communicationsAccess: r.from }, to: { communicationsAccess: input } }) },
      async (tx, allowed) => {
        const change = await setCommunicationsAccessTx(tx, allowed.userId, id, input);
        if (!change) return null;
        if (!change.changed) {
          unchanged = change.user;
          return null;
        }
        return { user: change.user, from: change.from };
      },
    );
    if (result) return ok(result.user);
    return unchanged ? ok(unchanged) : fail("not_found", NOT_FOUND);
  } catch (error) {
    return toResult(error);
  }
}
