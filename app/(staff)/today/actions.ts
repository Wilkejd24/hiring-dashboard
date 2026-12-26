"use server";

import { actorFromSession, isAccessRefused } from "@/data/access";
import { listMessageTemplates, type TemplateOption } from "@/data/access/messages";
import { getTodayContact, setLater, type LaterInput, type TodayContact } from "@/data/access/today";
import { errorFields } from "@/data/core/log";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { can } from "@/data/identity/permissions";
import { requireStaffSession } from "@/data/identity/session";

/**
 * "Later" and Undo. No revalidate: the row stays on screen as "Hidden until
 * tomorrow · Undo", and the next visit reads it from the database.
 */
export async function laterAction(input: LaterInput, undo: boolean): Promise<ActionResult<{ done: true }>> {
  const who = actorFromSession(await requireStaffSession());
  try {
    return await setLater(who, input, undo);
  } catch (error) {
    console.error("today.later_failed", errorFields(error));
    return fail("save_failed", "Couldn't save. Try again.");
  }
}

export type TodayDialogData = TodayContact & { templates: TemplateOption[] };

/** What a message or note dialog needs, asked for when its button is pressed. */
export async function todayDialogAction(applicationId: string): Promise<ActionResult<TodayDialogData>> {
  const staff = await requireStaffSession();
  const who = actorFromSession(staff);
  try {
    const contact = await getTodayContact(who, applicationId);
    if (!contact) return fail("not_found", "This candidate isn't available.");
    const templates = can(staff, "message.send") ? await listMessageTemplates(who) : [];
    return ok({ ...contact, templates });
  } catch (error) {
    if (isAccessRefused(error)) return fail("forbidden", "You do not have permission to do that.");
    console.error("today.dialog_failed", errorFields(error));
    return fail("save_failed", "Couldn't open that. Try again.");
  }
}
