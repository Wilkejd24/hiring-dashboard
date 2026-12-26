/** How every receipts setting is checked, refused, changed and recorded. */

import * as z from "zod";
import { fieldErrors } from "@/data/core/errors";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { type Tx } from "@/data/platform/db";
import { assertAccess, isAccessRefused, withAccess, type Actor, type UserActor } from "./index";

export const PERMISSION = "receipts.set_up" as const;

/** Each settings page reads only what it shows (story 19.7). A refusal is recorded; the read itself is not. */
export async function assertReceiptsSetup(actor: Actor | null): Promise<void> {
  await assertAccess(actor, { permission: PERMISSION, action: "receipt_setup.viewed", record: { type: "receipt_setup" } });
}

/** A refusal that is not about permission: rolls back and records nothing. */
export class SetupRefusal extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
  }
}

const invalid = (error: z.ZodError) => new SetupRefusal("invalid_input", "Check the highlighted fields.", fieldErrors(error));
export const badField = (field: string, message: string) => new SetupRefusal("invalid_input", "Check the highlighted fields.", { [field]: message });

export function parse<S extends z.ZodType>(schema: S, raw: unknown): z.infer<S> {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw invalid(parsed.error);
  return parsed.data;
}

/** The permission is checked before the input, so a refusal is recorded whatever was sent. */
export async function attempt<T>(actor: Actor | null, action: string, type: string, work: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    await assertAccess(actor, { permission: PERMISSION, action, record: { type } });
    return ok(await work());
  } catch (error) {
    if (isAccessRefused(error)) return fail("forbidden", error.message);
    if (error instanceof SetupRefusal) return fail(error.code, error.message, error.fields);
    throw error;
  }
}

/** One recorded change. `run` throws SetupRefusal to leave everything as it was. */
export function change<T>(actor: Actor | null, action: string, type: string, run: (tx: Tx, actor: UserActor) => Promise<T>, about: (r: T) => { id?: string; details?: Record<string, unknown> } = () => ({})) {
  return withAccess<T>(
    actor,
    { permission: PERMISSION, action, record: { type, id: (r) => about(r).id ?? null }, details: (r) => about(r).details ?? {} },
    run,
  );
}
