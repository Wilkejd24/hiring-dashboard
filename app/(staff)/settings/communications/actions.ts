"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { connectPlanningCenter, disconnectPlanningCenter } from "@/data/access/communications-calendar";
import { moveCommunicationsPlace, saveDeadlines, savePlaceSettings, setDesignUrl, type PlaceSettings } from "@/data/access/communications-settings";
import type { Deadlines } from "@/data/communications/deadlines";
import { errorFields } from "@/data/core/log";
import { fail, type ActionResult } from "@/data/core/result";
import { requireStaffSession } from "@/data/identity/session";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

/** Server actions for Settings > Communications (story 22.1). */

async function run<T>(call: (actor: ReturnType<typeof actorFromSession>) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  const actor = actorFromSession(await requireStaffSession());
  try {
    const result = await call(actor);
    if (result.ok) {
      revalidatePath("/settings/communications", "layout");
      // The menu, Home and the module's pages follow these.
      revalidatePath("/", "layout");
    }
    return result;
  } catch (error) {
    if (isAccessRefused(error)) return fail("forbidden", "You do not have permission to do that.");
    console.error("communications settings action failed", errorFields(error));
    return fail("save_failed", COULD_NOT_SAVE);
  }
}

export async function savePlaceAction(placeId: string, input: PlaceSettings) {
  return run((actor) => savePlaceSettings(actor, placeId, input));
}

export async function movePlaceAction(placeId: string, direction: "up" | "down") {
  return run((actor) => moveCommunicationsPlace(actor, placeId, direction));
}

export async function connectPlanningCenterAction(input: { id: string; secret: string }) {
  return run((actor) => connectPlanningCenter(actor, input));
}

export async function disconnectPlanningCenterAction() {
  return run((actor) => disconnectPlanningCenter(actor));
}

export async function setDesignUrlAction(url: string) {
  return run((actor) => setDesignUrl(actor, url));
}

export async function saveDeadlinesAction(input: Deadlines) {
  return run((actor) => saveDeadlines(actor, input));
}
