"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession } from "@/src/access";
import type { ActionResult } from "@/src/core/result";
import { createUser, setUserActive, updateUser, type UserSummary } from "@/src/access/users";
import { requireStaffSession } from "@/src/identity/session";

/** Form state for the user forms: null before the first submit. */
export type UserFormState = ActionResult<Pick<UserSummary, "id" | "name" | "email" | "appRole" | "active">> | null;

const text = (formData: FormData, key: string) => {
  const value = formData.get(key);
  return typeof value === "string" ? value : undefined;
};

function summary(result: ActionResult<UserSummary>): UserFormState {
  if (!result.ok) return result;
  const { id, name, email, appRole, active } = result.data;
  return { ok: true, data: { id, name, email, appRole, active } };
}

function revalidate(id?: string) {
  revalidatePath("/users");
  if (id) revalidatePath(`/users/${id}`);
  revalidatePath("/access-log");
}

/** E01-REQ-08: add a user. */
export async function addUserAction(_previous: UserFormState, formData: FormData): Promise<UserFormState> {
  const actor = actorFromSession(await requireStaffSession());
  const result = await createUser(actor, {
    email: text(formData, "email"),
    name: text(formData, "name") || undefined,
    appRole: text(formData, "appRole"),
  });
  if (result.ok) revalidate(result.data.id);
  return summary(result);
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
  const raw = formData.get("active");
  // Only "true" and "false" mean something; anything else is refused (retro A10).
  const active = raw === "true" ? true : raw === "false" ? false : raw;
  const result = await setUserActive(actor, id, active);
  if (result.ok) revalidate(id);
  return summary(result);
}
