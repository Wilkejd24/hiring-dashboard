// What every Communications operation shares: who may, the words of a refusal, and one recorded change to the plan.

import * as z from "zod";
import { NotPermittedError } from "@/data/core/errors";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { can, type Permission } from "@/data/identity/permissions";
import type { Tx } from "@/data/platform/db";
import { isAccessRefused, withAccess, type Actor, type UserActor } from "./index";

export const VIEW: Permission = "communications.view";
export const MANAGE: Permission = "communications.manage";

export const CLOSED = "Communications isn't available.";
export const ITEM_GONE = "This isn't on the plan any more.";
export const CHANGED = "Someone else changed this since you opened it. Reload the page to see it.";
export const DAY_TAKEN = "It is already there that day.";

export const isId = (id: unknown): id is string => z.uuid().safeParse(id).success;
export const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/** Whether they answer requests and change the plan: allowed to, with the module open to them. */
export const handles = (actor: UserActor) => can(actor, VIEW) && can(actor, MANAGE);

/** `communications.manage` alone does not open the module (see `ROLE_PERMISSIONS`). */
export function assertOpen(actor: UserActor) {
  if (!can(actor, VIEW)) throw new NotPermittedError("module_closed", CLOSED);
}

export class Refusal extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
  }
}
export const gone = () => new Refusal("not_found", ITEM_GONE);
export const changed = () => new Refusal("conflict", CHANGED);
export const invalid = (fields: Record<string, string>) => new Refusal("invalid_input", "Check the highlighted fields.", fields);

/** One recorded change to the plan. `run` throws Refusal to leave everything as it was. */
export async function change(actor: Actor | null, action: string, run: (tx: Tx, actor: UserActor) => Promise<string>): Promise<ActionResult<{ id: string }>> {
  try {
    return ok(
      await withAccess<{ id: string }>(actor, { permission: MANAGE, action, record: { type: "communication_item", id: (r) => r.id } }, async (tx, a) => {
        assertOpen(a);
        return { id: await run(tx, a) };
      }),
    );
  } catch (error) {
    if (isAccessRefused(error)) return fail("forbidden", error.message);
    if (error instanceof Refusal) return fail(error.code, error.message, error.fields);
    throw error;
  }
}
