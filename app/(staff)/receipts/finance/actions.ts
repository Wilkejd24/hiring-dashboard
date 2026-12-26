"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { markPaidBack, sendBack, undoPaidBack } from "@/data/access/receipts-hand-in";
import { errorFields } from "@/data/core/log";
import { fail, type ActionResult } from "@/data/core/result";
import { requireStaffSession } from "@/data/identity/session";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

/** Finance's changes to a hand-in (story 21.4). */

async function run<T>(call: (actor: ReturnType<typeof actorFromSession>) => Promise<ActionResult<T>>, stays: (data: T) => boolean = () => true): Promise<ActionResult<T>> {
  const actor = actorFromSession(await requireStaffSession());
  try {
    const result = await call(actor);
    // Revalidating renders the page being looked at again. Not when that page is about to be gone: the browser leaves it.
    if (result.ok && stays(result.data)) {
      revalidatePath("/receipts", "layout");
      revalidatePath("/");
    }
    return result;
  } catch (error) {
    if (isAccessRefused(error)) return fail("forbidden", "You do not have permission to do that.");
    console.error("finance.action_failed", errorFields(error));
    return fail("save_failed", COULD_NOT_SAVE);
  }
}

export async function markPaidBackAction(id: string) {
  return run((actor) => markPaidBack(actor, id));
}

export async function undoPaidBackAction(id: string) {
  return run((actor) => undoPaidBack(actor, id));
}

export async function sendBackAction(id: string, itemId: string, note: string) {
  return run((actor) => sendBack(actor, id, itemId, note), (data) => !data.emptied);
}
