/**
 * Epic 14, story 14.5: the one-click "Confirm" link in the staff email that tells the hiring manager a
 * candidate requested a time. The token is signed (HMAC-SHA256 with the app's own secret, `BETTER_AUTH_SECRET`)
 * and bound to one interview, the requested time, the moment of the request and the staff member it was
 * sent to. It lives 7 days or until the requested time, whichever is first. It is single-use by state:
 * confirming (or the candidate changing the request, or staff offering other times) changes the interview so the
 * token no longer matches. The token is never stored, logged or audited. Opening the link never confirms by
 * itself: the route confirms only for a signed-in staff user (email scanners have no session).
 */

const encoder = new TextEncoder();
export const CONFIRM_TOKEN_DAYS = 7;

export type ConfirmClaims = {
  /** The interview id. */
  i: string;
  /** The requested start (ms). */
  t: number;
  /** When the candidate asked (ms). */
  r: number;
  /** The staff user the email went to. */
  u: string;
  /** Expiry (ms). */
  e: number;
};

function secret(): string | null {
  const value = process.env.BETTER_AUTH_SECRET?.trim();
  return value ? value : null;
}

function toBase64Url(bytes: Uint8Array): string {
  let text = "";
  for (const b of bytes) text += String.fromCharCode(b);
  return btoa(text).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array | null {
  try {
    const padded = text.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat((4 - (text.length % 4)) % 4);
    const raw = atob(padded);
    return Uint8Array.from(raw, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

async function hmacKey(): Promise<CryptoKey | null> {
  const s = secret();
  if (!s) return null;
  return crypto.subtle.importKey("raw", encoder.encode(`interview-confirm:${s}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

/** The expiry of a request: 7 days after it was made, or the requested time if that comes first. */
export function confirmExpiry(requestedAt: Date, requestedStartsAt: Date): number {
  return Math.min(requestedAt.getTime() + CONFIRM_TOKEN_DAYS * 86_400_000, requestedStartsAt.getTime());
}

/** Signs the claims. Null when no app secret is set. */
export async function signConfirmToken(claims: ConfirmClaims): Promise<string | null> {
  const key = await hmacKey();
  if (!key) return null;
  const body = toBase64Url(encoder.encode(JSON.stringify(claims)));
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(body)));
  return `${body}.${toBase64Url(sig)}`;
}

/** The claims of a token with a good signature, else null. Expiry and the interview's state are checked by the caller. */
export async function readConfirmToken(token: string): Promise<ConfirmClaims | null> {
  if (token.length > 600 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) return null;
  const key = await hmacKey();
  if (!key) return null;
  const [body, sig] = token.split(".");
  const sigBytes = fromBase64Url(sig);
  if (!sigBytes) return null;
  const good = await crypto.subtle.verify("HMAC", key, sigBytes as BufferSource, encoder.encode(body));
  if (!good) return null;
  const bytes = fromBase64Url(body);
  if (!bytes) return null;
  try {
    const claims = JSON.parse(new TextDecoder().decode(bytes)) as Partial<ConfirmClaims>;
    if (typeof claims.i !== "string" || typeof claims.u !== "string" || typeof claims.t !== "number" || typeof claims.r !== "number" || typeof claims.e !== "number") return null;
    return { i: claims.i, t: claims.t, r: claims.r, u: claims.u, e: claims.e };
  } catch {
    return null;
  }
}
