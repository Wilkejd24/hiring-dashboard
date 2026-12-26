import { errorFields } from "@/data/core/log";

/**
 * The bot check adapter (AD-11, AD-E4-4): Cloudflare Turnstile. Only this
 * module calls the Turnstile service. Unless both `TURNSTILE_SECRET_KEY` and
 * `TURNSTILE_SITE_KEY` are set, the check is `skipped` (the page shows no
 * widget, so a check could only fail; the honeypot and rate limits still run;
 * the launch check requires both keys). A Turnstile outage is `unavailable`,
 * never `failed`. Tests swap in a fake with `setHumanCheckForTests`.
 */

export type HumanCheck = "passed" | "failed" | "skipped" | "unavailable";
export type HumanVerifier = (token: string | null, ip: string | null) => Promise<HumanCheck>;

/** The widget's `data-action` on the apply page; siteverify must echo it back. */
export const TURNSTILE_ACTION = "apply";

/** The host Turnstile must report the token was solved on: BETTER_AUTH_URL's, or null to skip that comparison. */
function expectedHostname(): string | null {
  const url = process.env.BETTER_AUTH_URL?.trim();
  if (!url) return null;
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const TIMEOUT_MS = 10_000;

const turnstile: HumanVerifier = async (token, ip) => {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) return "skipped";
  if (!turnstileSiteKey()) {
    // No widget is shown without the site key: refusing every submission would lock people out.
    console.error("turnstile.misconfigured", { missing: "TURNSTILE_SITE_KEY" });
    return "skipped";
  }
  if (!token || token.length > 2048) return "failed";
  const body = new FormData();
  body.set("secret", secret);
  body.set("response", token);
  if (ip) body.set("remoteip", ip);
  try {
    const response = await fetch(SITEVERIFY_URL, { method: "POST", body, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) {
      console.error("turnstile.unavailable", { status: response.status });
      return "unavailable";
    }
    // Cloudflare's siteverify rules: success, solved on this app's host, for the apply widget's action.
    // Never logged: the token, the hostname or the address.
    const result = (await response.json()) as { success?: unknown; hostname?: unknown; action?: unknown };
    if (result.success !== true) return "failed";
    const host = expectedHostname();
    if (host !== null && result.hostname !== host) return "failed";
    if (result.action !== TURNSTILE_ACTION) return "failed";
    return "passed";
  } catch (error) {
    // Never the token or the address: only the error's kind.
    console.error("turnstile.unavailable", errorFields(error));
    return "unavailable";
  }
};

let override: HumanVerifier | null = null;

/** Tests: use this verifier instead of Turnstile; null restores the default. */
export function setHumanCheckForTests(verifier: HumanVerifier | null) {
  override = verifier;
}

/** E04-REQ-12: "passed", "failed" (a person may retry), "unavailable" (Turnstile is down), or "skipped" when not set up. */
export async function verifyHuman(token: string | null, ip: string | null): Promise<HumanCheck> {
  return (override ?? turnstile)(token, ip);
}

/** The public site key for the widget, or null when Turnstile is not set up. */
export function turnstileSiteKey(): string | null {
  return process.env.TURNSTILE_SITE_KEY?.trim() || null;
}
