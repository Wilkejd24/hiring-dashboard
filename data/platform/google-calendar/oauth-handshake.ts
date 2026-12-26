// What keeps the sign-in with Google safe: state and PKCE, the signed cookie, and the address Google returns.

import { fromBase64Url, toBase64Url } from "@/data/core/base64url";
import { MIN_SECRET_LENGTH, appUrlIsHttps } from "./settings";

const encoder = new TextEncoder();

/** 32 random bytes as base64url: 43 characters, which RFC 7636 allows for a `code_verifier` and which also serves as `state`. */
export function randomUrlToken(): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
}

/** The S256 `code_challenge` for a verifier: base64url(SHA-256(verifier)). */
export async function codeChallengeFor(verifier: string): Promise<string> {
  return toBase64Url(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(verifier))));
}

export const OAUTH_COOKIE = "hd_gcal_oauth";
export const OAUTH_COOKIE_SECONDS = 600;
export const OAUTH_COOKIE_PATH = "/settings/calendar";
const COOKIE_PREFIX = "hiring-dashboard.gcal-oauth.v1:";

/** `self`: a staff member connecting their own calendar (story 15.1), not the church one. */
export type OAuthCookie = { state: string; verifier: string; userId: string; expiresAt: number; self?: boolean };

async function hmacKey(secret: string | undefined): Promise<CryptoKey> {
  if (!secret || secret.length < MIN_SECRET_LENGTH) throw new Error("FILE_LINK_SECRET is not set (at least 32 characters).");
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

/** The cookie value: `base64url(JSON)` + "." + `base64url(HMAC-SHA256)`, signed under `FILE_LINK_SECRET` with its own message prefix so no other token can pass as it. */
export async function signOAuthCookie(
  payload: { state: string; verifier: string; userId: string; self?: boolean },
  now: Date,
  secret: string | undefined = process.env.FILE_LINK_SECRET,
): Promise<string> {
  const key = await hmacKey(secret);
  const body = toBase64Url(encoder.encode(JSON.stringify({ s: payload.state, v: payload.verifier, u: payload.userId, e: Math.floor(now.getTime() / 1000) + OAUTH_COOKIE_SECONDS, ...(payload.self ? { k: 1 } : {}) })));
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(COOKIE_PREFIX + body)));
  return `${body}.${toBase64Url(signature)}`;
}

/** The cookie's contents, or null when it is missing, badly signed, expired or malformed. Never throws. */
export async function verifyOAuthCookie(
  value: string | null | undefined,
  now: Date,
  secret: string | undefined = process.env.FILE_LINK_SECRET,
): Promise<OAuthCookie | null> {
  try {
    if (!value) return null;
    const key = await hmacKey(secret);
    const parts = value.split(".");
    if (parts.length !== 2) return null;
    const signature = fromBase64Url(parts[1]);
    if (!signature) return null;
    const valid = await crypto.subtle.verify("HMAC", key, signature, encoder.encode(COOKIE_PREFIX + parts[0]));
    if (!valid) return null;
    const raw = fromBase64Url(parts[0]);
    if (!raw) return null;
    const data = JSON.parse(new TextDecoder().decode(raw)) as { s?: unknown; v?: unknown; u?: unknown; e?: unknown; k?: unknown };
    if (typeof data.s !== "string" || typeof data.v !== "string" || typeof data.u !== "string" || typeof data.e !== "number") return null;
    if (data.e * 1000 <= now.getTime()) return null;
    return { state: data.s, verifier: data.v, userId: data.u, expiresAt: data.e, ...(data.k === 1 ? { self: true } : {}) };
  } catch {
    return null;
  }
}

/** The `Set-Cookie` value that sets the OAuth cookie, or (null) clears it. HttpOnly, SameSite=Lax, Secure over https, Path=/settings/calendar, 10 minutes. */
export function oauthCookieHeader(value: string | null, secure: boolean = appUrlIsHttps()): string {
  return `${OAUTH_COOKIE}=${value ?? ""}; Path=${OAUTH_COOKIE_PATH}; HttpOnly; SameSite=Lax; Max-Age=${value === null ? 0 : OAUTH_COOKIE_SECONDS}${secure ? "; Secure" : ""}`;
}

/** The OAuth cookie's value from a request's `Cookie` header, or null. */
export function oauthCookieFrom(cookieHeader: string | null): string | null {
  for (const part of (cookieHeader ?? "").split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === OAUTH_COOKIE) return rest.join("=") || null;
  }
  return null;
}

/** True when two strings are equal, without stopping at the first difference. */
export function sameText(a: string, b: string): boolean {
  const x = encoder.encode(a);
  const y = encoder.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

/** The `email` in the `id_token` Google's token endpoint returned. Read without checking the signature: it came straight from Google over TLS (Google's web-server guide allows this). */
export function emailFromIdToken(idToken: string | undefined): string | null {
  if (!idToken) return null;
  const payload = fromBase64Url(idToken.split(".")[1] ?? "");
  if (!payload) return null;
  try {
    const email = (JSON.parse(new TextDecoder().decode(payload)) as { email?: unknown }).email;
    return typeof email === "string" && email.trim().length > 0 && email.trim().length <= 254 ? email.trim() : null;
  } catch {
    return null;
  }
}
