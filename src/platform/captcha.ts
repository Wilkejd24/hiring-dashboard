import { errorFields } from "@/src/core/log";

/**
 * The bot check adapter (AD-11, AD-E4-4): Cloudflare Turnstile. Only this
 * module calls the Turnstile service. `TURNSTILE_SECRET_KEY` unset: the check
 * is `skipped` (the honeypot and rate limits still run; the launch check
 * requires the key). Tests swap in a fake with `setHumanCheckForTests`.
 */

export type HumanCheck = "passed" | "failed" | "skipped";
export type HumanVerifier = (token: string | null, ip: string | null) => Promise<HumanCheck>;

const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const TIMEOUT_MS = 10_000;

const turnstile: HumanVerifier = async (token, ip) => {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return "skipped";
  if (!token || token.length > 2048) return "failed";
  const body = new FormData();
  body.set("secret", secret);
  body.set("response", token);
  if (ip) body.set("remoteip", ip);
  try {
    const response = await fetch(SITEVERIFY_URL, { method: "POST", body, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) {
      console.error("turnstile.unavailable", { status: response.status });
      return "failed";
    }
    const result = (await response.json()) as { success?: unknown };
    return result.success === true ? "passed" : "failed";
  } catch (error) {
    // Never the token or the address: only the error's kind.
    console.error("turnstile.unavailable", errorFields(error));
    return "failed";
  }
};

let override: HumanVerifier | null = null;

/** Tests: use this verifier instead of Turnstile; null restores the default. */
export function setHumanCheckForTests(verifier: HumanVerifier | null) {
  override = verifier;
}

/** E04-REQ-12: "passed", "failed" (a person may retry), or "skipped" when no secret is set. */
export async function verifyHuman(token: string | null, ip: string | null): Promise<HumanCheck> {
  return (override ?? turnstile)(token, ip);
}

/** The public site key for the widget, or null when Turnstile is not set up. */
export function turnstileSiteKey(): string | null {
  return process.env.TURNSTILE_SITE_KEY?.trim() || null;
}
