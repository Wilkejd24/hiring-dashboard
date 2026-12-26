/**
 * The secret box (E14, story 14.1, D14-4, INV-10): seals one small secret, the
 * Google refresh token, under `GOOGLE_TOKEN_KEY`. Pure Web Crypto, no database,
 * so it runs the same on Workers and Node.
 *
 * AES-256-GCM, a fresh random 96-bit IV for every seal, stored as
 * `IV || ciphertext+tag`. The additional authenticated data is the connection
 * id, so a sealed value can't be moved to another row. The layout follows
 * `data/hiring/new-hire-details-seal.ts`, with a raw 32-byte key instead of an
 * HKDF key derived from `FILE_LINK_SECRET`.
 *
 * Nothing here logs, or throws a message that holds a value.
 */

const IV_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;
const KEY_MESSAGE = "GOOGLE_TOKEN_KEY is not set (32 bytes, base64).";
const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** Decodes a base64 (or base64url) key; throws the one key message unless it is exactly 32 bytes. */
function keyBytes(base64: string | undefined): Uint8Array<ArrayBuffer> {
  const text = base64?.trim() ?? "";
  if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(text)) throw new Error(KEY_MESSAGE);
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    const binary = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
    bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  } catch {
    throw new Error(KEY_MESSAGE);
  }
  if (bytes.byteLength !== KEY_BYTES) throw new Error(KEY_MESSAGE);
  return bytes;
}

function importKey(base64: string | undefined): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", keyBytes(base64), "AES-GCM", false, ["encrypt", "decrypt"]);
}

/** True when `GOOGLE_TOKEN_KEY` (or the key given) is a usable 32-byte base64 key. Never throws. */
export function isKeyUsable(key: string | undefined = process.env.GOOGLE_TOKEN_KEY): boolean {
  try {
    keyBytes(key);
    return true;
  } catch {
    return false;
  }
}

/** Seals `plain` under the base64 `key` for `aad`. Callers pass `process.env.GOOGLE_TOKEN_KEY`. Output is `IV || ciphertext+tag`. */
export async function seal(
  plain: string,
  key: string | undefined,
  aad: string,
): Promise<Uint8Array<ArrayBuffer>> {
  const cryptoKey = await importKey(key);
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: encoder.encode(aad) }, cryptoKey, encoder.encode(plain)));
  const out = new Uint8Array(IV_BYTES + body.byteLength);
  out.set(iv, 0);
  out.set(body, IV_BYTES);
  return out;
}

/**
 * Opens a sealed value for the `aad` it was sealed with. Null for a wrong key,
 * wrong `aad` or changed bytes; never an error that names a value. Only a key
 * that is not 32 bytes throws (the key message).
 */
export async function open(
  sealed: Uint8Array,
  key: string | undefined,
  aad: string,
): Promise<string | null> {
  const cryptoKey = await importKey(key);
  if (sealed.byteLength <= IV_BYTES + TAG_BYTES) return null;
  try {
    const iv = sealed.slice(0, IV_BYTES);
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData: encoder.encode(aad) }, cryptoKey, sealed.slice(IV_BYTES));
    return decoder.decode(plain);
  } catch {
    return null;
  }
}
