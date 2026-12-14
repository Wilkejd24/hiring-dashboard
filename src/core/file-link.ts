/**
 * The 5-minute file link (AD-6, AD-16). A token is
 * `base64url(JSON {d, disp, exp, u})` + "." + `base64url(HMAC-SHA256)`,
 * signed with the secret `FILE_LINK_SECRET` through Web Crypto, so it works
 * the same in Node and on Workers. A missing or short secret fails closed:
 * no link is signed and no link is accepted.
 */

export const FILE_LINK_SECONDS = 300;

export const dispositions = ["inline", "attachment"] as const;
export type Disposition = (typeof dispositions)[number];

export type FileLinkClaims = {
  /** Document id. */
  d: string;
  disp: Disposition;
  /** Expiry, seconds since the epoch. */
  exp: number;
  /** The user the link was issued to. */
  u: string;
};

export type FileLinkCheck = { ok: true; claims: FileLinkClaims } | { ok: false; reason: "invalid" | "expired" };

const MIN_SECRET_LENGTH = 32;

function secretFrom(value: string | undefined): string {
  if (!value || value.length < MIN_SECRET_LENGTH) throw new Error("FILE_LINK_SECRET is not set (at least 32 characters).");
  return value;
}

const encoder = new TextEncoder();

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) return null;
  try {
    const binary = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(binary, (c) => c.charCodeAt(0)) as Uint8Array<ArrayBuffer>;
  } catch {
    return null;
  }
}

async function keyFor(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

/** Signs a link for one document, valid for 300 seconds from `now`. */
export async function signFileLink(
  claims: Omit<FileLinkClaims, "exp">,
  now: Date,
  secret: string | undefined = process.env.FILE_LINK_SECRET,
): Promise<{ token: string; expiresAt: Date }> {
  const key = await keyFor(secretFrom(secret));
  const exp = Math.floor(now.getTime() / 1000) + FILE_LINK_SECONDS;
  const payload = toBase64Url(encoder.encode(JSON.stringify({ d: claims.d, disp: claims.disp, exp, u: claims.u })));
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(payload)));
  return { token: `${payload}.${toBase64Url(signature)}`, expiresAt: new Date(exp * 1000) };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Checks the signature first (constant time), then the expiry. */
export async function verifyFileLink(
  token: string,
  now: Date,
  secret: string | undefined = process.env.FILE_LINK_SECRET,
): Promise<FileLinkCheck> {
  const key = await keyFor(secretFrom(secret));
  const parts = token.split(".");
  if (parts.length !== 2) return { ok: false, reason: "invalid" };
  const [payload, sig] = parts;
  const signature = fromBase64Url(sig);
  if (!payload || !signature) return { ok: false, reason: "invalid" };
  const valid = await crypto.subtle.verify("HMAC", key, signature as Uint8Array<ArrayBuffer>, encoder.encode(payload));
  if (!valid) return { ok: false, reason: "invalid" };

  let claims: unknown;
  try {
    claims = JSON.parse(new TextDecoder().decode(fromBase64Url(payload) ?? new Uint8Array()));
  } catch {
    return { ok: false, reason: "invalid" };
  }
  const c = claims as Partial<FileLinkClaims>;
  if (
    typeof c?.d !== "string" ||
    !UUID.test(c.d) ||
    typeof c.u !== "string" ||
    !dispositions.includes(c.disp as Disposition) ||
    typeof c.exp !== "number" ||
    !Number.isInteger(c.exp)
  ) {
    return { ok: false, reason: "invalid" };
  }
  if (Math.floor(now.getTime() / 1000) >= c.exp) return { ok: false, reason: "expired" };
  return { ok: true, claims: { d: c.d, disp: c.disp as Disposition, exp: c.exp, u: c.u } };
}
