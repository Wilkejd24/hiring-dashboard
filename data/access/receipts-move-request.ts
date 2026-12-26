/** How every step of the move is let in, read, refused and recorded. */

import { fail, ok, type ActionResult } from "@/data/core/result";
import { getDb, type Tx } from "@/data/platform/db";
import { MissingCopy } from "@/data/receipts/move/apply";
import { personSchema, sharedSchema } from "@/data/receipts/move/input";
import { personExists } from "@/data/receipts/move/plan";
import { MOVE_REQUEST_MAX_CHARS, type OldPerson, type OldShared } from "@/data/receipts/move/wire";
import { assertAccess, isAccessRefused, withAccess, type Actor, type UserActor } from "./index";

export const PERMISSION = "receipts.move" as const;

export class Refusal extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export const UNREADABLE = "Some of this backup can't be read. Make a new backup in the old app and try that one.";
const NO_PERSON = "That person isn't in the portal any more. Reload the page.";

export async function attempt<T>(actor: Actor | null, action: string, work: (actor: UserActor) => Promise<T>): Promise<ActionResult<T>> {
  try {
    const allowed = await assertAccess(actor, { permission: PERMISSION, action, record: { type: "receipt_move" } });
    return ok(await work(allowed));
  } catch (error) {
    if (isAccessRefused(error)) return fail("forbidden", error.message);
    if (error instanceof Refusal) return fail(error.code, error.message);
    if (error instanceof MissingCopy) return fail("missing_file", error.message);
    throw error;
  }
}

export function recorded<T>(actor: Actor | null, action: string, record: { type: string; id?: string | null }, run: (tx: Tx, actor: UserActor) => Promise<T>, details: (r: NonNullable<T>) => Record<string, unknown> = () => ({})) {
  return withAccess<T>(actor, { permission: PERMISSION, action, record, details: (r) => details(r as NonNullable<T>) }, run);
}

type PersonRequest = { userId: string; shared: OldShared; person: OldPerson };

/** A request is JSON text, so a large person's rows go as one piece. */
export function read(raw: unknown): unknown {
  if (typeof raw !== "string" || raw.length > MOVE_REQUEST_MAX_CHARS) throw new Refusal("too_large", "There is too much here for one step.");
  try {
    return JSON.parse(raw);
  } catch {
    throw new Refusal("invalid_input", UNREADABLE);
  }
}

export async function personRequest(raw: unknown): Promise<PersonRequest> {
  const body = read(raw) as { userId?: unknown; shared?: unknown; person?: unknown };
  const shared = sharedSchema.safeParse(body?.shared);
  const person = personSchema.safeParse(body?.person);
  if (!shared.success || !person.success) throw new Refusal("invalid_input", UNREADABLE);
  if (typeof body.userId !== "string" || !/^[0-9a-f-]{36}$/.test(body.userId) || !(await personExists(getDb(), body.userId))) throw new Refusal("no_person", NO_PERSON);
  return { userId: body.userId, shared: shared.data, person: person.data };
}
