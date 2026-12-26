"use server";

import { actorFromSession, isAccessRefused } from "@/data/access";
import { deleteFilter, saveFilter } from "@/data/access/receipts-add";
import { errorFields } from "@/data/core/log";
import { fail, type ActionResult } from "@/data/core/result";
import { requireStaffSession } from "@/data/identity/session";
import type { SavedFilter } from "@/data/receipts/list-filters";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

/** The person's named filters of My receipts (story 21.12). */

async function run<T>(call: (actor: ReturnType<typeof actorFromSession>) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  const actor = actorFromSession(await requireStaffSession());
  try {
    return await call(actor);
  } catch (error) {
    if (isAccessRefused(error)) return fail("forbidden", "You do not have permission to do that.");
    console.error("receipt.filter_action_failed", errorFields(error));
    return fail("save_failed", COULD_NOT_SAVE);
  }
}

export async function saveFilterAction(filter: SavedFilter) {
  return run((actor) => saveFilter(actor, filter));
}

export async function deleteFilterAction(name: string) {
  return run((actor) => deleteFilter(actor, name));
}
