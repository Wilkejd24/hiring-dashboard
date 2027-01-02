"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { addTrip, addUsualTripToday, changeTrip, deleteTrip, putBackTrip, removeUsualTrip, renameUsualTrip, repeatTrip, saveMyPlace } from "@/data/access/receipts-mileage";
import { errorFields } from "@/data/core/log";
import { fail, type ActionResult } from "@/data/core/result";
import { requireStaffSession } from "@/data/identity/session";
import type { TripEnd, TripInput } from "@/data/receipts/trip-model";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

/** Server actions for the mileage pages (story 21.3). */

async function run<T>(call: (actor: ReturnType<typeof actorFromSession>) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  const actor = actorFromSession(await requireStaffSession());
  try {
    const result = await call(actor);
    if (result.ok) revalidatePath("/receipts/mileage", "layout");
    return result;
  } catch (error) {
    if (isAccessRefused(error)) return fail("forbidden", "You do not have permission to do that.");
    console.error("mileage action failed", errorFields(error));
    return fail("save_failed", COULD_NOT_SAVE);
  }
}

export async function addTripAction(input: TripInput, asUsual: string | null, id: string) {
  return run((actor) => addTrip(actor, input, asUsual, id));
}

export async function changeTripAction(id: string, input: TripInput, asUsual: string | null) {
  return run((actor) => changeTrip(actor, id, input, asUsual));
}

export async function deleteTripAction(id: string) {
  return run((actor) => deleteTrip(actor, id));
}

export async function repeatTripAction(id: string, pressId: string) {
  return run((actor) => repeatTrip(actor, id, undefined, pressId));
}

export async function addUsualTripAction(id: string, pressId: string) {
  return run((actor) => addUsualTripToday(actor, id, undefined, pressId));
}

export async function renameUsualTripAction(id: string, name: string) {
  return run((actor) => renameUsualTrip(actor, id, name));
}

export async function removeUsualTripAction(id: string) {
  return run((actor) => removeUsualTrip(actor, id));
}

export async function saveMyPlaceAction(which: "home" | "area", place: TripEnd | null) {
  return run((actor) => saveMyPlace(actor, which, place));
}

export async function putBackTripAction(id: string) {
  return run((actor) => putBackTrip(actor, id));
}
