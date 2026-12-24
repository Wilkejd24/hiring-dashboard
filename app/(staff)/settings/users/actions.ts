"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession } from "@/src/access";
import type { ActionResult } from "@/src/core/result";
import { createUser, setCommunicationsAccess, setFinanceAccess, setUserActive, updateUser, type UpdatedUser } from "@/src/access/users";
import { requireStaffSession } from "@/src/identity/session";
import { activeFromForm } from "./form-values";
import { sendWelcomeTo } from "./welcome";

/** Form state for the user forms: null before the first submit. */
export type UserFormState = ActionResult<Pick<UpdatedUser, "id" | "name" | "email" | "appRole" | "active" | "financeAccess" | "communicationsAccess" | "upcomingInterviews" | "connectedHiringCalendar"> & { welcome?: "sent" | "failed" }> | null;

const text = (formData: FormData, key: string) => {
  const value = formData.get(key);
  return typeof value === "string" ? value : undefined;
};

function summary(result: ActionResult<UpdatedUser>): UserFormState {
  if (!result.ok) return result;
  const { id, name, email, appRole, active, financeAccess, communicationsAccess, upcomingInterviews, connectedHiringCalendar } = result.data;
  return { ok: true, data: { id, name, email, appRole, active, financeAccess, communicationsAccess, ...(upcomingInterviews ? { upcomingInterviews } : {}), ...(connectedHiringCalendar ? { connectedHiringCalendar } : {}) } };
}

function revalidate(id?: string) {
  revalidatePath("/settings/users");
  if (id) revalidatePath(`/settings/users/${id}`);
  revalidatePath("/settings/access-log");
}

/** E01-REQ-08: add a user. */
export async function addUserAction(_previous: UserFormState, formData: FormData): Promise<UserFormState> {
  const actor = actorFromSession(await requireStaffSession());
  const result = await createUser(actor, {
    email: text(formData, "email"),
    name: text(formData, "name") || undefined,
    appRole: text(formData, "appRole"),
  });
  if (!result.ok) return result;
  // Story 19.24: sent after they are saved, so an email that fails leaves them added.
  const sent = formData.get("welcome") === "on" ? await sendWelcomeTo(actor, result.data.id) : undefined;
  const welcome = sent && (sent === "sent" || sent === "held" ? "sent" : "failed");
  revalidate(result.data.id);
  const added = summary(result);
  return added?.ok && welcome ? { ok: true, data: { ...added.data, welcome } } : added;
}

/** E01-REQ-09/10: change a user's name and app role. */
export async function updateUserAction(_previous: UserFormState, formData: FormData): Promise<UserFormState> {
  const actor = actorFromSession(await requireStaffSession());
  const id = text(formData, "id") ?? "";
  const result = await updateUser(actor, id, { name: text(formData, "name"), appRole: text(formData, "appRole") });
  if (result.ok) revalidate(id);
  return summary(result);
}

/** E01-REQ-09/10: deactivate or reactivate a user. */
export async function setUserActiveAction(_previous: UserFormState, formData: FormData): Promise<UserFormState> {
  const actor = actorFromSession(await requireStaffSession());
  const id = text(formData, "id") ?? "";
  const result = await setUserActive(actor, id, activeFromForm(formData.get("active")));
  if (result.ok) revalidate(id);
  return summary(result);
}

/** Story 21.1: switch a user's finance access on or off. */
export async function setFinanceAccessAction(_previous: UserFormState, formData: FormData): Promise<UserFormState> {
  const actor = actorFromSession(await requireStaffSession());
  const id = text(formData, "id") ?? "";
  const result = await setFinanceAccess(actor, id, activeFromForm(formData.get("on")));
  if (result.ok) {
    revalidate(id);
    // Their own menu and Settings tabs follow the switch.
    revalidatePath("/", "layout");
  }
  return summary(result);
}

/** Story 22.1: switch a user's communications access on or off. */
export async function setCommunicationsAccessAction(_previous: UserFormState, formData: FormData): Promise<UserFormState> {
  const actor = actorFromSession(await requireStaffSession());
  const id = text(formData, "id") ?? "";
  const result = await setCommunicationsAccess(actor, id, activeFromForm(formData.get("on")));
  if (result.ok) {
    revalidate(id);
    revalidatePath("/", "layout");
  }
  return summary(result);
}
