"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession, isAccessRefused } from "@/src/access";
import { answerTimeOff, undoYes } from "@/src/access/time-off-answering";
import { askForTimeOff, changeAsked, markTimeOffSeen, takeBackAsked, type AskInput } from "@/src/access/time-off-asking";
import { getAskForm } from "@/src/access/time-off-views";
import { errorFields } from "@/src/core/log";
import { fail, ok, type ActionResult } from "@/src/core/result";
import { requireStaffSession } from "@/src/identity/session";

/** Server actions for time off (epic 24). */

async function run<T>(call: (actor: ReturnType<typeof actorFromSession>) => Promise<ActionResult<T>>, changes = true): Promise<ActionResult<T>> {
  const actor = actorFromSession(await requireStaffSession());
  try {
    const result = await call(actor);
    if (result.ok && changes) {
      revalidatePath("/");
      revalidatePath("/time-off");
    }
    return result;
  } catch (error) {
    if (isAccessRefused(error)) return fail("forbidden", error.message);
    console.error("time off action failed", errorFields(error));
    return fail("save_failed", "Couldn't save. Check your connection and try again.");
  }
}

export async function openAskAction() {
  return run(async (actor) => ok(await getAskForm(actor)), false);
}

export async function askForTimeOffAction(input: AskInput) {
  return run((actor) => askForTimeOff(actor, input));
}

export async function changeAskedAction(id: string, stamp: string, input: AskInput) {
  return run((actor) => changeAsked(actor, id, stamp, input));
}

export async function takeBackAskedAction(id: string, stamp: string) {
  return run((actor) => takeBackAsked(actor, id, stamp));
}

export async function answerTimeOffAction(id: string, stamp: string, answer: { yes: true } | { yes: false; reason: string }) {
  return run((actor) => answerTimeOff(actor, id, stamp, answer));
}

export async function undoYesAction(id: string, stamp: string) {
  return run((actor) => undoYes(actor, id, stamp));
}

export async function markTimeOffSeenAction(id: string, stamp: string) {
  return run((actor) => markTimeOffSeen(actor, id, stamp));
}
