"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "./auth";
import { requestSignInLink, safeNext, signInWithCode } from "./sign-in";
import { SIGN_IN_REQUEST_COOKIE } from "./sign-in-code";
import { errorFields } from "@/data/core/log";

/** `asked`: the address a code was asked for; null after "Use a different email". `times`: how often, so asking again is announced again. */
export type SignInFormState = { asked?: string | null; message?: string; error?: string; times: number };

export async function requestSignInLinkAction(previous: SignInFormState, formData: FormData): Promise<SignInFormState> {
  // "Use a different email". The request itself still stands: its link may be opened elsewhere.
  if (formData.get("different")) {
    (await cookies()).delete(SIGN_IN_REQUEST_COOKIE);
    return { asked: null, times: 0 };
  }
  const email = formData.get("email");
  const result = await requestSignInLink({ email, next: formData.get("next") }, await headers());
  if (!result.ok) return { asked: previous.asked, error: result.error.message, times: 0 };
  return { asked: String(email).trim().toLowerCase(), message: result.data.message, times: previous.times + 1 };
}

/**
 * `tries` makes each answer a new one, so the same words are said again. `go`: signed in, and where to; the browser opens
 * it as a new page. Not `redirect()`: Next.js would fetch that address twice, and an interview's Confirm link acts on it.
 */
export type CodeFormState = { error?: string; go?: string; tries: number };

export async function signInWithCodeAction(previous: CodeFormState, formData: FormData): Promise<CodeFormState> {
  const result = await signInWithCode({ code: formData.get("code") }, await headers());
  const tries = previous.tries + 1;
  return result.ok ? { go: safeNext(formData.get("next")), tries } : { error: result.error.message, tries };
}

export async function signOutAction(): Promise<void> {
  try {
    await getAuth().api.signOut({ headers: await headers() });
  } catch (error) {
    console.error("session.sign_out_failed", errorFields(error));
  }
  redirect("/sign-in");
}
