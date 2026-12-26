import { after } from "next/server";
import { errorFields } from "@/data/core/log";

/**
 * Runs work after the response is sent (AD-17): Next's `after()`, which is
 * `waitUntil` on Workers. Outside a request (scripts, tests without a
 * scheduler) nothing runs here and the text sweep picks the work up later.
 * Tests capture the task with `setAfterResponseForTests` to run it after the
 * response is in hand.
 */

export type AfterResponseTask = () => Promise<unknown>;

let override: ((task: AfterResponseTask) => void) | null = null;

/** Tests: receive each task instead of `after()`; null restores the default. */
export function setAfterResponseForTests(scheduler: ((task: AfterResponseTask) => void) | null) {
  override = scheduler;
}

export function runAfterResponse(task: AfterResponseTask): void {
  if (override) return override(task);
  try {
    after(task);
  } catch (error) {
    console.error("after_response.unavailable", errorFields(error));
  }
}
