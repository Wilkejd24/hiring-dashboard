"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { addPlace, addToPlan, changePlace, deleteItem, markReady, moveDay, removePlace, takeOff, updateItem, type PlaceChange } from "@/data/access/communications";
import { skipEvent } from "@/data/access/communications-calendar";
import { addDesignToItem } from "@/data/access/communications-design";
import type { AddInput, ItemInput } from "@/data/communications/model";
import { errorFields } from "@/data/core/log";
import { fail, type ActionResult } from "@/data/core/result";
import { requireStaffSession } from "@/data/identity/session";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

/** Server actions for the communications pages (story 22.1). */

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
    return fail("save_failed", COULD_NOT_SAVE);
  }
}

/** Story 22.9: an event in Planning Center needs no plan, or does after all. */
export async function skipEventAction(id: string, skip: boolean) {
  return run((actor) => skipEvent(actor, id, skip));
}

/** Story 22.11: straight on the plan. */
export async function addToPlanAction(input: AddInput) {
  return run((actor) => addToPlan(actor, input));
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

export async function markReadyAction(places: { id: string; version: number }[]) {
  return run((actor) => markReady(actor, places));
}

/** Story 22.7: design is kept with the request; this makes one for an item that has none. */
export async function addDesignToItemAction(itemId: string) {
  return run((actor) => addDesignToItem(actor, itemId));
}
