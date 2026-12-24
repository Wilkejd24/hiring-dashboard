"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession, isAccessRefused } from "@/src/access";
import { changeRequest, declineRequest, markAnswersSeen, sendRequest, takeBackRequest } from "@/src/access/communication-requests";
import type { RequestInput } from "@/src/communications/model";
import { errorFields } from "@/src/core/log";
import { fail, type ActionResult } from "@/src/core/result";
import { requireStaffSession } from "@/src/identity/session";

/** Server actions for requests (story 22.3). */

async function run<T>(call: (actor: ReturnType<typeof actorFromSession>) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  const actor = actorFromSession(await requireStaffSession());
  try {
    const result = await call(actor);
    if (result.ok) {
      revalidatePath("/communications", "layout");
      revalidatePath("/");
    }
    return result;
  } catch (error) {
    if (isAccessRefused(error)) return fail("forbidden", "You do not have permission to do that.");
    console.error("communications request action failed", errorFields(error));
    return fail("save_failed", "Couldn't save. Check your connection and try again.");
  }
}

export async function sendRequestAction(input: RequestInput) {
  return run((actor) => sendRequest(actor, input));
}

export async function changeRequestAction(id: string, stamp: string, input: RequestInput) {
  return run((actor) => changeRequest(actor, id, stamp, input));
}

export async function takeBackRequestAction(id: string, stamp: string) {
  return run((actor) => takeBackRequest(actor, id, stamp));
}

export async function declineRequestAction(id: string, stamp: string, reason: string) {
  return run((actor) => declineRequest(actor, id, stamp, reason));
}

export async function markAnswersSeenAction(shown: { id: string; stamp: string }[]) {
  return run((actor) => markAnswersSeen(actor, shown));
}
