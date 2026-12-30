"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession } from "@/data/access";
import { completeMyTask } from "@/data/access/my-tasks";
import { completeOwnStep } from "@/data/access/offboarding-own";
import { requireStaffSession } from "@/data/identity/session";

/** Story 20.3: "Mark done" on one's own task, from Home or My tasks. */
export async function completeMyTaskAction(taskId: string, leaving?: boolean): Promise<{ ok: true } | { ok: false; message: string }> {
  const who = actorFromSession(await requireStaffSession());
  try {
    // Story 26.8: an offboarding step has its own door.
    const result = await (leaving ? completeOwnStep : completeMyTask)(who, taskId);
    // The row goes (or moves to Done) whether it was just finished or was no longer there.
    revalidatePath("/", "layout");
    return result.ok ? { ok: true } : { ok: false, message: result.error.message };
  } catch {
    return { ok: false, message: "Couldn't save just now. Try again in a moment." };
  }
}
