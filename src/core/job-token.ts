/**
 * A 60-second token that lets the Worker's cron handler start a job through
 * the app's own fetch (story 2.5). A token is `base64url(JSON {job, exp})` +
 * "." + `base64url(HMAC-SHA256)`, signed with `FILE_LINK_SECRET` over a
 * message with its own prefix, so a file link's signature can never pass as
 * a job token or the other way round. A token names one job (`text_sweep`, or
 * story 6.7's daily `purge`, story 9.4's one-minute `message_release`) and passes only that job's route. A missing or
 * short secret fails closed.
 */

export const JOB_TOKEN_SECONDS = 60;

export const jobs = ["text_sweep", "purge", "message_release", "onboarding_reminders", "interview_sync", "posts_write"] as const;
export type Job = (typeof jobs)[number];

const MESSAGE_PREFIX = "hiring-dashboard.job-token.v1:";
const MIN_SECRET_LENGTH = 32;
const encoder = new TextEncoder();

function secretFrom(value: string | undefined): string {
  if (!value || value.length < MIN_SECRET_LENGTH) throw new Error("FILE_LINK_SECRET is not set (at least 32 characters).");
  return value;
}

function toBase64Url(bytes: Uint8Array): string {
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

async function keyFor(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

/** Signs a token for `job`, valid for 60 seconds from `now`. */
export async function signJobToken(job: Job, now: Date, secret: string | undefined = process.env.FILE_LINK_SECRET): Promise<string> {
  const key = await keyFor(secretFrom(secret));
  const exp = Math.floor(now.getTime() / 1000) + JOB_TOKEN_SECONDS;
  const payload = toBase64Url(encoder.encode(JSON.stringify({ job, exp })));
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(MESSAGE_PREFIX + payload)));
  return `${payload}.${toBase64Url(signature)}`;
}

/**
 * True only for an unexpired token for `job` with a valid signature. Never
 * throws: a missing secret, a malformed token or a forged one is false.
 */
export async function verifyJobToken(
  token: string | null | undefined,
  job: Job,
  now: Date,
  secret: string | undefined = process.env.FILE_LINK_SECRET,
): Promise<boolean> {
  try {
    if (!token) return false;
    const key = await keyFor(secretFrom(secret));
    const parts = token.split(".");
    if (parts.length !== 2) return false;
    const [payload, sig] = parts;
    const signature = fromBase64Url(sig);
    if (!payload || !signature) return false;
    if (!(await crypto.subtle.verify("HMAC", key, signature, encoder.encode(MESSAGE_PREFIX + payload)))) return false;
    const claims = JSON.parse(new TextDecoder().decode(fromBase64Url(payload) ?? new Uint8Array())) as { job?: unknown; exp?: unknown };
    if (claims.job !== job || typeof claims.exp !== "number" || !Number.isInteger(claims.exp)) return false;
    return Math.floor(now.getTime() / 1000) < claims.exp;
  } catch {
    return false;
  }
}

/** The token from an `Authorization: Bearer <token>` header, or null. */
export function bearerToken(header: string | null): string | null {
  const match = header?.match(/^Bearer ([A-Za-z0-9_.-]+)$/);
  return match ? match[1] : null;
}
