/**
 * Share link tokens and the review cookies (story 3.3, AD-24, AD-26).
 *
 * - A token is 32 bytes of `crypto.getRandomValues`, base64url (43
 *   characters). Only its SHA-256 is stored; the address `/r#<token>` is
 *   shown once. No log line, audit event, page or URL path or query holds it.
 * - The review cookies are signed with keys derived from `FILE_LINK_SECRET`
 *   by HKDF-SHA256, one info label per purpose (`review-viewer-v1`,
 *   `review-pending-v1`), so neither can pass as the other or as a file link.
 *   Each value starts with its type prefix (`rv1`, `rp1`) and is checked with
 *   `crypto.subtle.verify`. Whether the link is alive comes only from the
 *   database, never from a cookie.
 *
 * Web Crypto only, so it runs the same on Workers and Node. A missing or
 * short secret fails closed (throws).
 */

export const LINK_TOKEN_BYTES = 32;
/** base64url of 32 bytes, no padding. */
export const LINK_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** AD-26: the viewer cookie lasts 90 days and is re-issued on each page view. */
export const VIEWER_COOKIE_SECONDS = 90 * 24 * 60 * 60;
/** AD-26: the pending cookie (token checked, no name yet) lasts 30 minutes. */
export const PENDING_COOKIE_SECONDS = 30 * 60;

const VIEWER_PREFIX = "rv1";
const PENDING_PREFIX = "rp1";
const VIEWER_INFO = "review-viewer-v1";
const PENDING_INFO = "review-pending-v1";
const HKDF_SALT = "hiring-dashboard/review";

const MIN_SECRET_LENGTH = 32;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const encoder = new TextEncoder();

function secretFrom(value: string | undefined): string {
  if (!value || value.length < MIN_SECRET_LENGTH) throw new Error("FILE_LINK_SECRET is not set (at least 32 characters).");
  return value;
}

export function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]+$/.test(text)) return null;
  try {
    const binary = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(binary, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

/** AD-24: a new share link token, 256 random bits as 43 base64url characters. */
export function makeLinkToken(): string {
  const bytes = new Uint8Array(LINK_TOKEN_BYTES);
  crypto.getRandomValues(bytes);
  return toBase64Url(bytes);
}

/** True when `value` has a token's shape (43 base64url characters). */
export function isLinkTokenShape(value: unknown): value is string {
  return typeof value === "string" && LINK_TOKEN_PATTERN.test(value);
}

/** AD-24: SHA-256 of the token's text, the 32 bytes stored in `share_link.token_hash`. */
export async function hashLinkToken(token: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(token)));
}

const keyCache = new Map<string, Promise<CryptoKey>>();

/** AD-26: an HMAC-SHA256 key derived from the secret for one purpose. */
function derivedKey(info: string, secret: string): Promise<CryptoKey> {
  const cacheKey = `${info}\u0000${secret}`;
  let key = keyCache.get(cacheKey);
  if (!key) {
    key = (async () => {
      const base = await crypto.subtle.importKey("raw", encoder.encode(secret), "HKDF", false, ["deriveKey"]);
      return crypto.subtle.deriveKey(
        { name: "HKDF", hash: "SHA-256", salt: encoder.encode(HKDF_SALT), info: encoder.encode(info) },
        base,
        { name: "HMAC", hash: "SHA-256", length: 256 },
        false,
        ["sign", "verify"],
      );
    })();
    keyCache.set(cacheKey, key);
    key.catch(() => keyCache.delete(cacheKey));
  }
  return key;
}

async function sign(info: string, body: string, secret: string | undefined): Promise<string> {
  const key = await derivedKey(info, secretFrom(secret));
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(body)));
  return `${body}.${toBase64Url(mac)}`;
}

/** Splits `body.signature` and checks the signature (constant time). Null when it does not verify. */
async function verified(info: string, value: string, secret: string | undefined): Promise<string[] | null> {
  const key = await derivedKey(info, secretFrom(secret));
  const cut = value.lastIndexOf(".");
  if (cut <= 0) return null;
  const body = value.slice(0, cut);
  const mac = fromBase64Url(value.slice(cut + 1));
  if (!mac) return null;
  const ok = await crypto.subtle.verify("HMAC", key, mac, encoder.encode(body));
  return ok ? body.split(".") : null;
}

const seconds = (now: Date) => Math.floor(now.getTime() / 1000);

/** The viewer cookie's name for one link (one cookie per link, T9). */
export function viewerCookieName(linkId: string): string {
  return `review_${linkId}`;
}

/** The pending cookie's name for one link. */
export function pendingCookieName(linkId: string): string {
  return `review_pending_${linkId}`;
}

/** The path both review cookies are scoped to. */
export function reviewCookiePath(linkId: string): string {
  return `/review/${linkId}`;
}

/** AD-26: `rv1.<linkId>.<viewerId>.<issuedAt>` and its HMAC under the viewer key. */
export function signViewerCookie(claims: { linkId: string; viewerId: string }, now: Date, secret: string | undefined = process.env.FILE_LINK_SECRET) {
  return sign(VIEWER_INFO, `${VIEWER_PREFIX}.${claims.linkId}.${claims.viewerId}.${seconds(now)}`, secret);
}

/** AD-26: `rp1.<linkId>.<issuedAt>` and its HMAC under the pending key. */
export function signPendingCookie(claims: { linkId: string }, now: Date, secret: string | undefined = process.env.FILE_LINK_SECRET) {
  return sign(PENDING_INFO, `${PENDING_PREFIX}.${claims.linkId}.${seconds(now)}`, secret);
}

function freshIssuedAt(text: string | undefined, now: Date, maxAge: number): number | null {
  if (!text || !/^\d{1,12}$/.test(text)) return null;
  const issuedAt = Number(text);
  const age = seconds(now) - issuedAt;
  // A little clock skew forward is tolerated; anything older than the cookie's life is refused.
  return age >= -300 && age < maxAge ? issuedAt : null;
}

/**
 * The viewer named in a viewer cookie for `linkId`, or null when the value is
 * missing, forged, of another type (`rp1`), for another link, or older than 90 days.
 */
export async function verifyViewerCookie(
  value: string | undefined,
  linkId: string,
  now: Date,
  secret: string | undefined = process.env.FILE_LINK_SECRET,
): Promise<{ viewerId: string; issuedAt: number } | null> {
  if (!value || value.length > 300) return null;
  const parts = await verified(VIEWER_INFO, value, secret);
  if (!parts || parts.length !== 4) return null;
  const [prefix, cookieLinkId, viewerId, issued] = parts;
  if (prefix !== VIEWER_PREFIX || cookieLinkId !== linkId || !UUID.test(linkId) || !UUID.test(viewerId)) return null;
  const issuedAt = freshIssuedAt(issued, now, VIEWER_COOKIE_SECONDS);
  return issuedAt === null ? null : { viewerId, issuedAt };
}

/** True when `value` is a pending cookie for `linkId` issued in the last 30 minutes. */
export async function verifyPendingCookie(
  value: string | undefined,
  linkId: string,
  now: Date,
  secret: string | undefined = process.env.FILE_LINK_SECRET,
): Promise<boolean> {
  if (!value || value.length > 200) return false;
  const parts = await verified(PENDING_INFO, value, secret);
  if (!parts || parts.length !== 3) return false;
  const [prefix, cookieLinkId, issued] = parts;
  return prefix === PENDING_PREFIX && cookieLinkId === linkId && UUID.test(linkId) && freshIssuedAt(issued, now, PENDING_COOKIE_SECONDS) !== null;
}

/**
 * Design note: `Secure` comes from the request, so local e2e over
 * `http://localhost` still gets the cookie. Every other origin gets `Secure`.
 */
export function cookieSecure(requestUrl: string): boolean {
  try {
    const url = new URL(requestUrl);
    return !(url.protocol === "http:" && (url.hostname === "localhost" || url.hostname === "127.0.0.1"));
  } catch {
    return true;
  }
}

export type ReviewCookie = {
  name: string;
  value: string;
  path: string;
  maxAge: number;
  httpOnly: true;
  sameSite: "lax";
  secure: boolean;
};

export async function viewerCookie(linkId: string, viewerId: string, now: Date, secure: boolean): Promise<ReviewCookie> {
  return {
    name: viewerCookieName(linkId),
    value: await signViewerCookie({ linkId, viewerId }, now),
    path: reviewCookiePath(linkId),
    maxAge: VIEWER_COOKIE_SECONDS,
    httpOnly: true,
    sameSite: "lax",
    secure,
  };
}

export async function pendingCookie(linkId: string, now: Date, secure: boolean): Promise<ReviewCookie> {
  return {
    name: pendingCookieName(linkId),
    value: await signPendingCookie({ linkId }, now),
    path: reviewCookiePath(linkId),
    maxAge: PENDING_COOKIE_SECONDS,
    httpOnly: true,
    sameSite: "lax",
    secure,
  };
}

/** A `Set-Cookie` header value for a route handler's response. */
export function serializeCookie(c: { name: string; value: string; path: string; maxAge: number; secure: boolean }): string {
  return `${c.name}=${c.value}; Path=${c.path}; Max-Age=${c.maxAge}; HttpOnly; SameSite=Lax${c.secure ? "; Secure" : ""}`;
}
