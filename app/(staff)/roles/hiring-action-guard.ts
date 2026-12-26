// What every hiring server action does around its access call: who is asking, errors as form errors, and redrawing pages.

import { revalidatePath } from "next/cache";
import { actorFromSession } from "@/data/access";
import { errorFields } from "@/data/core/log";
import { fail, type ActionResult } from "@/data/core/result";
import { requireStaffSession } from "@/data/identity/session";

/** Form state for the hiring forms: null before the first submit. */
export type FormState<T = null> = ActionResult<T> | null;

export async function actor() {
  return actorFromSession(await requireStaffSession());
}

/** Every hiring page reads from these records; refresh them all after a change. */
export function revalidateHiring() {
  revalidatePath("/", "layout");
}

// A server-side failure (the database, not the connection): the request did reach us.
const SAVE_FAILED_MESSAGE = "Couldn't save just now. Try again in a moment.";

/**
 * E02-UX-99: an unexpected error from an access function becomes a form error,
 * so the dialog keeps what was typed. Only the access call is wrapped; Next's
 * redirect (thrown by redirect() and requireStaffSession) stays outside.
 */
export async function guarded<T>(
  call: () => Promise<ActionResult<T>>,
): Promise<ActionResult<T>> {
  try {
    return await call();
  } catch (error) {
    console.error("hiring action failed", errorFields(error));
    return fail("save_failed", SAVE_FAILED_MESSAGE);
  }
}

/** Drops the payload: the forms only need ok or the error. */
export function bare<T>(result: ActionResult<T>): FormState {
  return result.ok ? { ok: true, data: null } : result;
}
