"use client";

// Turning someone's portal access off or on: the one press, on their page in People and on their offboarding.

import { useActionState } from "react";
import { setUserActiveAction, type UserFormState } from "@/app/(staff)/settings/users/actions";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";
import { announceSaved } from "@/components/display/saved-message";

const fields = (id: string, active: boolean) => {
  const data = new FormData();
  data.set("id", id);
  data.set("active", String(active));
  return data;
};

/** The one call, with what to say after it. A failure is answered in the same shape as a refusal. */
async function setActive(data: FormData): Promise<NonNullable<UserFormState>> {
  const result = await setUserActiveAction(null, data).catch(() => null);
  return result ?? { ok: false, error: { code: "save_failed", message: COULD_NOT_SAVE } };
}

export async function turnOnAgain(id: string) {
  const result = await setActive(fields(id, true));
  announceSaved(result.ok ? "Portal access is on again" : result.error.message);
}

export function useSetActive(done: (id: string) => void) {
  return useActionState<UserFormState, FormData>(async (_previous, data) => {
    const result = await setActive(data);
    if (result.ok) done(String(data.get("id")));
    return result;
  }, null);
}
