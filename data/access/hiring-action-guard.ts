// What every hiring server action does around its access call: the form state, errors as form errors, and redrawing pages.

import { revalidatePath } from "next/cache";
import { type ActionResult } from "@/data/core/result";
import { guardedBy } from "@/data/access/guarded-action";

/** Form state for the hiring forms: null before the first submit. */
export type FormState<T = null> = ActionResult<T> | null;

/** Every hiring page reads from these records; refresh them all after a change. */
export function revalidateHiring() {
  revalidatePath("/", "layout");
}

// A server-side failure (the database, not the connection): the request did reach us.
const SAVE_FAILED_MESSAGE = "Couldn't save just now. Try again in a moment.";

export const guarded = guardedBy("hiring action failed", SAVE_FAILED_MESSAGE);

/** Drops the payload: the forms only need ok or the error. */
export function bare<T>(result: ActionResult<T>): FormState {
  return result.ok ? { ok: true, data: null } : result;
}
