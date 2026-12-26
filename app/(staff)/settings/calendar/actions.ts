"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { disconnectCalendar, saveSchedulingSettings } from "@/data/access/calendar";
import { errorFields } from "@/data/core/log";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { requireStaffSession } from "@/data/identity/session";

/** Server actions for Settings > Calendar (story 14.1, E14-REQ-05, 06). */

const FAILED_MESSAGE = "Couldn't reach the dashboard. Check your connection and try again.";
const REFUSED_MESSAGE = "You do not have permission to do that.";

/** E14-REQ-06: save the scheduling settings. Field messages come back with `fields`. */
export async function saveSchedulingSettingsAction(input: unknown): Promise<ActionResult<{ changed: string[] }>> {
  const actor = actorFromSession(await requireStaffSession());
  try {
    const result = await saveSchedulingSettings(actor, input);
    if (result.ok) revalidatePath("/settings/calendar");
    return result;
  } catch (error) {
    if (isAccessRefused(error)) return fail("forbidden", REFUSED_MESSAGE);
    console.error("scheduling settings action failed", errorFields(error));
    return fail("save_failed", FAILED_MESSAGE);
  }
}

/** E14-REQ-05: Disconnect, after the person confirmed. Only the connecting user or a user manager may. */
export async function disconnectCalendarAction(): Promise<ActionResult<{ disconnected: boolean }>> {
  const actor = actorFromSession(await requireStaffSession());
  try {
    const result = await disconnectCalendar(actor);
    revalidatePath("/settings/calendar");
    return result.ok ? ok(result.data) : result;
  } catch (error) {
    if (isAccessRefused(error)) return fail("forbidden", error.domainMessage ?? REFUSED_MESSAGE);
    console.error("calendar disconnect action failed", errorFields(error));
    return fail("save_failed", FAILED_MESSAGE);
  }
}
