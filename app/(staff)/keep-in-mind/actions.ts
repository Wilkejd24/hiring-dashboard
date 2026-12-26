"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession } from "@/data/access";
import { keepInMind, removeFromKeepInMind } from "@/data/access/keep-in-mind";
import { addToOtherRole, otherRoleOptions, type OtherRoleOptions } from "@/data/access/other-role";
import { errorFields } from "@/data/core/log";
import { fail, type ActionResult } from "@/data/core/result";
import { requireStaffSession } from "@/data/identity/session";

/** Story 16.8: the "Add to another role" and "Keep in mind" dialogs call these. */

const FAILED = "Couldn't save just now. Try again in a moment.";

async function actor() {
  return actorFromSession(await requireStaffSession());
}

async function guarded<T>(call: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    return await call();
  } catch (error) {
    console.error("keep-in-mind action failed", errorFields(error));
    return fail("save_failed", FAILED);
  }
}

async function changed<T>(call: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  const result = await guarded(call);
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

export async function otherRoleOptionsAction(applicationId: string): Promise<ActionResult<OtherRoleOptions>> {
  const who = await actor();
  return guarded(() => otherRoleOptions(who, applicationId));
}

export async function addToOtherRoleAction(
  applicationId: string,
  input: { roleId: string; reason: string; files: boolean; answers: boolean; notes: boolean; endOriginal: boolean },
): Promise<ActionResult<{ applicationId: string; roleId: string }>> {
  const who = await actor();
  return changed(() => addToOtherRole(who, applicationId, input));
}

export async function keepInMindAction(applicationId: string, note: string): Promise<ActionResult<{ added: boolean }>> {
  const who = await actor();
  return changed(() => keepInMind(who, applicationId, { note }));
}

export async function removeFromKeepInMindAction(personId: string): Promise<ActionResult<{ removed: boolean }>> {
  const who = await actor();
  return changed(() => removeFromKeepInMind(who, personId));
}
