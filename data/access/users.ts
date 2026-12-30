import { and, desc, eq } from "drizzle-orm";
import { calendarConnection } from "@/data/hiring/schema";
import { upcomingInterviewCountTx } from "@/data/hiring/interviews";
import { can } from "@/data/identity/permissions";
import { recordAuditEvent } from "@/data/core/audit";
import { auditEvent, user } from "@/data/core/schema";
import { fail, ok, type ActionResult } from "@/data/core/result";
import {
  createUserSchema,
  createUserTx,
  duplicateEmail,
  fieldErrors,
  findUserByEmail,
  getUserTx,
  isUniqueViolation,
  listUsersTx,
  setUserActiveTx,
  updateUserSchema,
  updateUserTx,
  userIdSchema,
  UserInputError,
  type CreateUserInput,
  type UserChange,
  type UserSummary,
} from "@/data/identity/users";
import { getDb } from "@/data/platform/db";
import { AccessRefusedError, assertAccess, withAccess, type Actor } from "./index";

/**
 * Users and what each may use, through the data access layer (E01-REQ-08..10, 13).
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

/** Story 26.1: since when their portal access is off and who turned it off, as the log has it. Not itself recorded. */
export async function accessOff(actor: Actor | null, id: string): Promise<{ at: Date; by: string } | null> {
  await assertAccess(actor, { permission: "user.manage", action: "user.viewed", record: { type: "user", id } });
  if (!userIdSchema.safeParse(id).success) return null;
  const [row] = await getDb()
    .select({ at: auditEvent.occurredAt, by: user.name })
    .from(auditEvent)
    .innerJoin(user, eq(user.id, auditEvent.actorUserId))
    .where(and(eq(auditEvent.recordId, id), eq(auditEvent.action, "user.deactivated"), eq(auditEvent.outcome, "allowed")))
    .orderBy(desc(auditEvent.occurredAt))
    .limit(1);
  return row ?? null;
}

const created = (u: UserSummary) => {
  const { email, name, appRole, onboardingLevel, receiptsLevel, communicationsLevel, financeAccess } = u;
  return { email, name, appRole, onboardingLevel, receiptsLevel, communicationsLevel, financeAccess };
};

/** How many people one press adds. */
const ADD_MAX = 100;

/**
 * E01-REQ-08, story 19.22: adds active people, all of them or none. Event `user.created` on each. What is wrong is
 * named per person: `fields` is keyed `<place in the list>.<field>`.
 */
export async function createUsers(actor: Actor | null, input: unknown): Promise<ActionResult<UserSummary[]>> {
  // A refused actor is refused before validation, so the refusal is recorded.
  const permitted = await permissionFirst<UserSummary[]>(actor, "user.created");
  if (permitted) return permitted;
  if (!Array.isArray(input) || input.length === 0) return fail("invalid_input", "Add a name and email first.");
  if (input.length > ADD_MAX) return fail("invalid_input", `Add up to ${ADD_MAX} people at a time.`);
  const people: CreateUserInput[] = [];
  const fields: Record<string, string> = {};
  const wrong = (at: number, found: Record<string, string>) => Object.entries(found).forEach(([key, message]) => (fields[`${at}.${key}`] ??= message));
  input.forEach((one, at) => {
    const parsed = createUserSchema.safeParse(one);
    if (!parsed.success) return wrong(at, fieldErrors(parsed.error));
    if (people.some((p) => p.email === parsed.data.email)) wrong(at, { email: "This email address is in the list twice." });
    people.push(parsed.data);
  });
  if (Object.keys(fields).length) return fail("invalid_input", "Check the highlighted fields.", fields);

  /** Everyone whose address is taken, so one try shows them all. */
  const taken = async (db: Parameters<typeof findUserByEmail>[0]) => {
    let first: UserInputError | null = null;
    for (const [at, { email }] of people.entries()) {
      const existing = await findUserByEmail(db, email);
      if (!existing) continue;
      const error = duplicateEmail(existing.name);
      first ??= error;
      wrong(at, error.fields ?? {});
    }
    return first && fail<UserSummary[]>(first.code, first.message, fields);
  };

  try {
    let refused: ActionResult<UserSummary[]> | null = null;
    const added = await withAccess<UserSummary[] | null>(
      actor,
      // `withAccess` writes the event of the first; the others' are written beside it.
      { permission: "user.manage", action: "user.created", record: { type: "user", id: (u) => u[0]!.id }, details: (u) => created(u[0]!) },
      async (tx, allowed) => {
        refused = await taken(tx);
        if (refused) return null;
        const done: UserSummary[] = [];
        for (const one of people) done.push(await createUserTx(tx, allowed.userId, one));
        for (const u of done.slice(1)) {
          await recordAuditEvent(tx, { actorUserId: allowed.userId, action: "user.created", outcome: "allowed", recordType: "user", recordId: u.id, details: created(u) });
        }
        return done;
      },
    );
    return added ? ok(added) : refused!;
  } catch (error) {
    // Two admins adding the same email at once: the loser gets the same answer.
    if (isUniqueViolation(error)) return (await taken(getDb())) ?? fail("duplicate_email", "One of these email addresses was just added. Try again.");
    return toResult(error);
  }
}

/** One person; `fields` is keyed by the field. */
export async function createUser(actor: Actor | null, input: unknown): Promise<ActionResult<UserSummary>> {
  const result = await createUsers(actor, [input]);
  if (result.ok) return ok(result.data[0]!);
  const { code, message, fields } = result.error;
  return fail(code, message, fields && Object.fromEntries(Object.entries(fields).map(([key, text]) => [key.slice(2), text])));
}

/** `upcomingInterviews`: set when this change took away hiring access from someone still on interviews ahead. */
export type UpdatedUser = UserSummary & { upcomingInterviews?: number; connectedHiringCalendar?: true };

/**
 * E01-REQ-09/10, story 19.22: changes name and access. Event `user.updated` with from/to.
 * Saving what is already there returns the user unchanged, with no event.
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
        const before = { ...change.user, ...change.from } as UserSummary;
        if (can(before, "candidate.view") && !can(change.user, "candidate.view")) {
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
