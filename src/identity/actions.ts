"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "./auth";
import { requestSignInLink } from "./sign-in";

export type SignInFormState = { message?: string; error?: string };

export async function requestSignInLinkAction(
  _previous: SignInFormState,
  formData: FormData,
): Promise<SignInFormState> {
  const result = await requestSignInLink({ email: formData.get("email") }, await headers());
  return result.ok ? { message: result.data.message } : { error: result.error.message };
}

export async function signOutAction(): Promise<void> {
  try {
    await getAuth().api.signOut({ headers: await headers() });
  } catch (error) {
    console.error("session.sign_out_failed", {
      error: error instanceof Error ? error.message : String(error),
    });
  }
  redirect("/sign-in");
}
