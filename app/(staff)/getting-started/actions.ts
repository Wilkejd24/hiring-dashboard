"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { actorFromSession } from "@/data/access";
import { clearProgress, saveProgress } from "@/data/access/getting-started";
import { errorFields } from "@/data/core/log";
import type { ProgressItem, ProgressState, StepKey } from "@/data/core/getting-started-model";
import { requireStaffSession } from "@/data/identity/session";

/** Story 19.10: the only thing "Getting started" ever writes or clears is how far the signed-in person is. */
async function save(item: ProgressItem, state: ProgressState = "done"): Promise<boolean> {
  const actor = actorFromSession(await requireStaffSession());
  try {
    const saved = await saveProgress(actor, item, state);
    revalidatePath("/", "layout");
    return saved;
  } catch (error) {
    console.error("getting started action failed", errorFields(error));
    return false;
  }
}

/** From the end of a practice; the page stays. */
export async function finishStepAction(step: StepKey): Promise<boolean> {
  return save(step);
}

export async function phoneDoneAction() {
  await save("phone");
  redirect("/");
}

export async function phoneSkippedAction() {
  await save("phone", "skipped");
  redirect("/");
}

export async function hideCardAction() {
  await save("card");
}

export async function allSetReadAction() {
  await save("all-set");
}

export async function receiptsOfferShowAction() {
  await save("offer:receipts");
  redirect("/receipts/practice/receipt");
}

export async function receiptsOfferLaterAction() {
  await save("offer:receipts");
}

/** Story 19.19: everything as the first time. A failure shows the error page rather than a Home where nothing changed. */
export async function startOverAction() {
  await clearProgress(actorFromSession(await requireStaffSession()));
  revalidatePath("/", "layout");
  redirect("/");
}
