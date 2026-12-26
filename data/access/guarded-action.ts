// A server action's access call, where an unexpected error becomes a form error.

import { errorFields } from "@/data/core/log";
import { fail, type ActionResult } from "@/data/core/result";

/**
 * E02-UX-99: an unexpected error from an access function becomes a form error,
 * so the dialog keeps what was typed. Only the access call is wrapped; Next's
 * redirect (thrown by redirect() and requireStaffSession) stays outside.
 */
export function guardedBy(logLine: string, message: string) {
  return async function guarded<T>(call: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
    try {
      return await call();
    } catch (error) {
      console.error(logLine, errorFields(error));
      return fail("save_failed", message);
    }
  };
}
