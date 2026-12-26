import * as z from "zod";
import { NotPermittedError } from "@/data/core/errors";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { type Tx } from "@/data/platform/db";
import { type Person } from "@/data/time-off/model";
import { readApprover } from "@/data/time-off/queries";
import { Refusal } from "./communications";
import { isAccessRefused, withAccess, type Actor, type UserActor } from "./index";

/** What the changes of time off share: how one is run, and how a request is told apart from the one seen before. */

export const USE = "time_off.use" as const;

export const GONE = "This request isn’t there any more.";
export const CHANGED = "This request changed since you opened it. Reload the page to see it.";
export const CHECK = "Check the highlighted fields.";

export const isId = (id: unknown): id is string => z.uuid().safeParse(id).success;
export const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
export const stampOf = (row: { updatedAt: Date }) => row.updatedAt.toISOString();
/** A later moment than the one before, so a stamp seen earlier never matches again. */
export const after = (row: { updatedAt: Date }) => new Date(Math.max(Date.now(), row.updatedAt.getTime() + 1));

const CLOSED = "Time off isn’t set up yet.";
export const closed = () => new NotPermittedError("module_closed", CLOSED);
/** Whether this person answers requests: the approver, and nobody else, admin or not. */
export const decides = (approver: Person, userId: string) => approver.id === userId;

export async function approverTx(tx: Tx): Promise<Person> {
  const found = await readApprover(tx);
  if (!found) throw closed();
  return found;
}

/** One change. `run` throws Refusal to leave everything as it was. */
export async function change<T extends { id: string }>(actor: Actor | null, action: string, run: (tx: Tx, actor: UserActor) => Promise<T>, details?: (result: T) => Record<string, unknown>): Promise<ActionResult<T>> {
  try {
    return ok(await withAccess<T>(actor, { permission: USE, action, record: { type: "time_off", id: (r) => (r as T).id }, details: details && ((r) => details(r as T)) }, run));
  } catch (error) {
    if (isAccessRefused(error)) return fail("forbidden", error.message);
    if (error instanceof Refusal) return fail(error.code, error.message, error.fields);
    throw error;
  }
}

