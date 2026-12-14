import * as z from "zod";
import { getAuth, type Auth } from "./auth";

/** E01-REQ-02: every address gets exactly this answer. */
export const SIGN_IN_CONFIRMATION =
  "If that address belongs to a staff account, a sign-in link is on its way. It works once and expires in 15 minutes.";

/** E01-REQ-04: shown when a link is reused, expired or otherwise refused. */
export const SIGN_IN_LINK_REFUSED =
  "That sign-in link has expired or was already used. Request a new link below.";

export const signInRequestSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email({ error: "Enter a valid email address." })),
});

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; message: string } };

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
      body: { email: parsed.data.email, callbackURL: "/", errorCallbackURL: "/sign-in" },
      headers,
    });
  } catch (error) {
    // Never reveal a failure to the requester; it would differ by address.
    console.error("sign_in_link.request_failed", {
      error: error instanceof Error ? error.message : String(error),
    });
  }
  return { ok: true, data: { message: SIGN_IN_CONFIRMATION } };
}
