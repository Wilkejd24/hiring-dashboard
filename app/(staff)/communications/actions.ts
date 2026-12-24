"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession, isAccessRefused } from "@/src/access";
import { addItem, addPlace, changePlace, deleteItem, markReady, moveDay, removePlace, takeOff, updateItem, type PlaceChange } from "@/src/access/communications";
import { refreshDesignBrief, saveBrief, setDesignPlaces, setDesignState } from "@/src/access/communications-design";
import type { BriefValues, DesignState } from "@/src/communications/design";
import type { ItemInput } from "@/src/communications/model";
import { errorFields } from "@/src/core/log";
import { fail, type ActionResult } from "@/src/core/result";
import { requireStaffSession } from "@/src/identity/session";

/** Server actions for the communications pages (stories 22.1 and 22.2). */

async function run<T>(call: (actor: ReturnType<typeof actorFromSession>) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  const actor = actorFromSession(await requireStaffSession());
  try {
    const result = await call(actor);
    if (result.ok) {
      revalidatePath("/communications", "layout");
      // Home shows requests waiting and answers (story 22.3).
      revalidatePath("/");
    }
    return result;
  } catch (error) {
    if (isAccessRefused(error)) return fail("forbidden", "You do not have permission to do that.");
    console.error("communications action failed", errorFields(error));
    return fail("save_failed", "Couldn't save. Check your connection and try again.");
  }
}

export async function addItemAction(input: ItemInput, from: { id: string; stamp: string } | null = null) {
  return run((actor) => addItem(actor, input, new Date(), from));
}

export async function updateItemAction(id: string, input: ItemInput, options: { version: number; moveDays: boolean }) {
  return run((actor) => updateItem(actor, id, input, options));
}

export async function deleteItemAction(id: string, version: number) {
  return run((actor) => deleteItem(actor, id, version));
}

export async function addPlaceAction(itemId: string, input: { placeId: string; day: string }) {
  return run((actor) => addPlace(actor, itemId, input));
}

export async function changePlaceAction(itemPlaceId: string, input: PlaceChange) {
  return run((actor) => changePlace(actor, itemPlaceId, input));
}

export async function removePlaceAction(itemPlaceId: string) {
  return run((actor) => removePlace(actor, itemPlaceId));
}

export async function moveDayAction(dateId: string, from: string, to: string) {
  return run((actor) => moveDay(actor, dateId, from, to));
}

export async function takeOffAction(dateId: string, from: string) {
  return run((actor) => takeOff(actor, dateId, from));
}

export async function markReadyAction(itemPlaceId: string, version: number) {
  return run((actor) => markReady(actor, itemPlaceId, version));
}

export async function setDesignPlacesAction(itemId: string, placeIds: string[]) {
  return run((actor) => setDesignPlaces(actor, itemId, placeIds));
}

export async function setDesignStateAction(itemId: string, version: string, state: DesignState) {
  return run((actor) => setDesignState(actor, itemId, version, state));
}

export async function saveBriefAction(itemId: string, input: { version: string; values: BriefValues; state?: DesignState }) {
  return run((actor) => saveBrief(actor, itemId, input));
}

export async function refreshBriefAction(itemId: string, version: string) {
  return run((actor) => refreshDesignBrief(actor, itemId, version));
}
