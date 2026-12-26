import { emailSchema } from "@/data/core/email";
import * as z from "zod";
import type { ActionResult } from "@/data/core/result";
import { getAuth, type Auth } from "./auth";
import { readRequestCookie } from "./sign-in-code";
import { errorFields } from "@/data/core/log";

/** E01-REQ-02: every address gets exactly this answer. */
export const SIGN_IN_CONFIRMATION =
  "If that address belongs to a staff account, a sign-in link is on its way. The email starts with a 6-digit code: type it here, or tap the link. Both last 15 minutes.";

/** Story 19.21: what a refused code says. The same words whether or not anyone has the address. */
export const CODE_WRONG = "That code isn’t right. Check the newest email.";
export const CODE_STOPPED = "That code has stopped working. Send a new one.";
export const CODE_LIMITED = "Too many codes were not right. Use the link in the email, or try again tomorrow.";
export const CODE_INCOMPLETE = "Type all 6 digits of the code.";
export const CODE_FAILED = "That didn’t work just now. Try again.";

/** E01-REQ-04: shown when a link is reused, expired or otherwise refused. */
export const SIGN_IN_LINK_REFUSED =
  "That sign-in link has expired or was already used. Request a new link below.";

/** Where sign-in may send someone afterwards besides `/`: only the interview Confirm link of story 14.5. */
export function safeNext(next: unknown): string {
  return typeof next === "string" && /^\/interviews\/confirm\/[A-Za-z0-9_.-]{1,600}$/.test(next) ? next : "/";
}

export const signInRequestSchema = z.object({
  email: emailSchema,
});

export type { ActionResult } from "@/data/core/result";

/**
 * Asks for a sign-in link. Known, unknown and inactive addresses all get the
 * same result; only a malformed address is reported back.
 */
export async function requestSignInLink(
  input: unknown,
  headers: Headers,
  auth: Auth = getAuth(),
): Promise<ActionResult<{ message: string }>> {
  const parsed = signInRequestSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: { code: "invalid_email", message: parsed.error.issues[0]?.message ?? "Enter a valid email address." },
    };
  }

  try {
    await auth.api.signInMagicLink({
      body: { email: parsed.data.email, callbackURL: safeNext((input as { next?: unknown } | null)?.next), errorCallbackURL: "/sign-in" },
      headers,
    });
  } catch (error) {
    // Never reveal a failure to the requester; it would differ by address.
    console.error("sign_in_link.request_failed", errorFields(error));
  }
  return { ok: true, data: { message: SIGN_IN_CONFIRMATION } };
}

/** The address this browser asked for a code with, while the cookie lasts; so a page opened again still has the code field. */
export function askedAddress(cookie: string | undefined): string | null {
  return readRequestCookie(cookie)?.email ?? null;
}

/** Signs in with the emailed code (story 19.21). The session cookie goes out with the server action's answer. */
export async function signInWithCode(input: unknown, headers: Headers, auth: Auth = getAuth()): Promise<ActionResult<null>> {
  const typed = (input as { code?: unknown } | null)?.code;
  const code = typeof typed === "string" ? typed.replace(/\D/g, "") : "";
  if (code.length !== 6) return { ok: false, error: { code: "code_incomplete", message: CODE_INCOMPLETE } };
  try {
    const result = await auth.api.signInCode({ body: { code }, headers });
    if (result.ok) return { ok: true, data: null };
    if (result.reason === "wrong_code") return { ok: false, error: { code: "code_wrong", message: CODE_WRONG } };
    if (result.reason === "limit_email" || result.reason === "limit_address") return { ok: false, error: { code: "code_limited", message: CODE_LIMITED } };
    return { ok: false, error: { code: "code_stopped", message: CODE_STOPPED } };
  } catch (error) {
    console.error("sign_in_code.failed", errorFields(error));
    return { ok: false, error: { code: "code_failed", message: CODE_FAILED } };
  }
}
