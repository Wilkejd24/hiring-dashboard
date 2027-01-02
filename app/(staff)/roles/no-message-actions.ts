"use server";

// The server action for "Don't send anything" on people already declined.

import { revalidatePath } from "next/cache";
import { guardedBy } from "@/data/access/guarded-action";
import { chooseNoMessage } from "@/data/access/no-message";
import { actor } from "@/data/access/staff-actor";
import { CONNECTION } from "@/components/forms/connection-error";

const guarded = guardedBy("no message action failed", CONNECTION);

export type NoMessageResult = { applicationId: string; ok: boolean; note?: string };

/** One at a time, each its own change and event, as if chosen from each profile. At most a batch's 100. */
export async function noMessageAction(applicationIds: string[]): Promise<NoMessageResult[]> {
  const who = await actor();
  const results: NoMessageResult[] = [];
  for (const applicationId of applicationIds.slice(0, 100)) {
    const result = await guarded(() => chooseNoMessage(who, applicationId));
    results.push(result.ok ? { applicationId, ok: true } : { applicationId, ok: false, note: result.error.message });
  }
  revalidatePath("/", "layout");
  return results;
}
