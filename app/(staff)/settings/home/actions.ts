"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { deletePortalLink, movePortalLink, removePortalNotice, savePortalLink, savePortalNotice } from "@/data/access/portal";
import { errorFields } from "@/data/core/log";
import { fail, type ActionResult } from "@/data/core/result";
import { requireStaffSession } from "@/data/identity/session";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

/** Server actions for Settings > Home page (story 19.3). */

async function run<T>(call: (actor: ReturnType<typeof actorFromSession>) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  const actor = actorFromSession(await requireStaffSession());
  try {
    const result = await call(actor);
    if (result.ok) {
      revalidatePath("/settings/home");
      revalidatePath("/");
    }
    return result;
  } catch (error) {
    if (isAccessRefused(error)) return fail("forbidden", "You do not have permission to do that.");
    console.error("home page action failed", errorFields(error));
    return fail("save_failed", COULD_NOT_SAVE);
  }
}

export async function savePortalLinkAction(id: string | null, input: unknown) {
  return run((actor) => savePortalLink(actor, id, input));
}

export async function deletePortalLinkAction(id: string) {
  return run((actor) => deletePortalLink(actor, id));
}

export async function movePortalLinkAction(id: string, direction: "up" | "down") {
  return run((actor) => movePortalLink(actor, id, direction));
}

export async function savePortalNoticeAction(input: unknown) {
  return run((actor) => savePortalNotice(actor, input));
}

export async function removePortalNoticeAction() {
  return run((actor) => removePortalNotice(actor));
}
