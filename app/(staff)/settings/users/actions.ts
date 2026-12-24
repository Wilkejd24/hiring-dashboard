"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession, isAccessRefused } from "@/src/access";
import { getInHands, type InHands } from "@/src/access/leaving";
import { createUsers, setUserActive, updateUser } from "@/src/access/users";
import { errorFields } from "@/src/core/log";
import { fail, ok, type ActionResult } from "@/src/core/result";
import { requireStaffSession } from "@/src/identity/session";
import { formatDayTime } from "../../format";
import { activeFromForm } from "./form-values";

export type SavedUser = { name: string; upcomingInterviews?: number; connectedHiringCalendar?: true };
/** Form state for the deactivate form: null before the first submit. */
export type UserFormState = ActionResult<SavedUser> | null;

const text = (formData: FormData, key: string) => {
  const value = formData.get(key);
  return typeof value === "string" ? value : undefined;
};

const saved = (result: ActionResult<SavedUser>): ActionResult<SavedUser> =>
  result.ok ? ok({ name: result.data.name, upcomingInterviews: result.data.upcomingInterviews, connectedHiringCalendar: result.data.connectedHiringCalendar }) : result;

/** E01-REQ-08, story 19.22: adds people, all or none. */
export async function addPeopleAction(people: unknown): Promise<ActionResult<{ names: string[] }>> {
  const result = await createUsers(actorFromSession(await requireStaffSession()), people);
  if (!result.ok) return result;
  revalidatePath("/settings", "layout");
  return ok({ names: result.data.map((u) => u.name) });
}

/** E01-REQ-09/10, story 19.22: changes someone's name, or what they can use. */
export async function updateUserAction(id: string, input: unknown): Promise<ActionResult<SavedUser>> {
  // A page always says what it showed, so it never puts back what another admin just changed.
  if ((input as { access?: unknown } | null)?.access && !(input as { was?: unknown }).was) return fail("invalid_input", "Reload the page and try again.");
  const result = await updateUser(actorFromSession(await requireStaffSession()), id, input);
  // Their own menu and Settings follow what they can use.
  if (result.ok) revalidatePath("/", "layout");
  return saved(result);
}

export type InHandsView = Omit<InHands, "interviews"> & { interviews: { id: string; href: string; when: string | null; candidate: string; roleTitle: string }[] };

/** Story 19.22: what is still in someone's hands, before a module is turned off. */
export async function inHandsAction(id: string): Promise<ActionResult<InHandsView>> {
  try {
    const found = await getInHands(actorFromSession(await requireStaffSession()), id);
    if (!found) return fail("not_found", "That person isn’t in the portal any more. Reload the page.");
    return ok({
      ...found,
      interviews: found.interviews.map((i) => ({ id: i.id, href: `/roles/${i.roleId}/applications/${i.applicationId}`, when: i.startsAt && formatDayTime(i.startsAt), candidate: i.candidate, roleTitle: i.roleTitle })),
    });
  } catch (error) {
    if (isAccessRefused(error)) return fail("forbidden", "You do not have permission to do that.");
    console.error("in hands read failed", errorFields(error));
    return fail("read_failed", "Couldn’t check what is still in their hands. Nothing has changed. Try again.");
  }
}

/** E01-REQ-09/10: deactivate or reactivate a user. */
export async function setUserActiveAction(_previous: UserFormState, formData: FormData): Promise<UserFormState> {
  const id = text(formData, "id") ?? "";
  const result = await setUserActive(actorFromSession(await requireStaffSession()), id, activeFromForm(formData.get("active")));
  if (result.ok) revalidatePath("/settings", "layout");
  return saved(result);
}
