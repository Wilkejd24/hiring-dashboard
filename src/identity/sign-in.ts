import * as z from "zod";
import type { ActionResult } from "@/src/core/result";
import { getAuth, type Auth } from "./auth";
import { errorFields } from "@/src/core/log";

/** E01-REQ-02: every address gets exactly this answer. */
export const SIGN_IN_CONFIRMATION =
  "If that address belongs to a staff account, a sign-in link is on its way. It works once and expires in 15 minutes.";

/** E01-REQ-04: shown when a link is reused, expired or otherwise refused. */
export const SIGN_IN_LINK_REFUSED =
  "That sign-in link has expired or was already used. Request a new link below.";

/** Where sign-in may send someone afterwards besides `/`: only the interview Confirm link of story 14.5. */
export function safeNext(next: unknown): string {
  return typeof next === "string" && /^\/interviews\/confirm\/[A-Za-z0-9_.-]{1,600}$/.test(next) ? next : "/";
}

export const signInRequestSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email({ error: "Enter a valid email address." })),
});

export type { ActionResult } from "@/src/core/result";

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
