/** The id for one press of "repeat" or "add for today". A press that failed lends it to the next, so a retry adds nothing. */

import type { ActionResult } from "@/data/core/result";

const failed = new Map<string, string>();

export async function withPressId<T>(what: string, send: (pressId: string) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  // The day is part of it: a press tomorrow is another trip.
  const key = `${new Date().toDateString()} ${what}`;
  const id = failed.get(key) ?? crypto.randomUUID();
  failed.delete(key);
  let sent = false;
  try {
    const result = await send(id);
    sent = result.ok;
    return result;
  } finally {
    if (!sent) failed.set(key, id);
  }
}
