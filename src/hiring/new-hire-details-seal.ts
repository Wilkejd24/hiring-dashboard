import * as z from "zod";

/**
 * The new hire's details and how they are sealed (E08-REQ-42, 43, AD-E8-4).
 * Pure: Web Crypto and Zod only, no database, so it runs the same on Workers
 * and Node and is unit-tested without a database.
 *
 * The details are the only sensitive personal data in Epic 8: a mailing
 * address and a third party's name and phone. They are stored only as
 * AES-256-GCM ciphertext, with a random 96-bit IV per write, stored as
 * `IV || ciphertext+tag`. The additional authenticated data is the onboarding
 * id, so a sealed row can't be swapped to another hire. The key comes from
 * `FILE_LINK_SECRET` by HKDF-SHA256 with info `new-hire-details-v1`.
 *
 * Nothing here logs, throws a message that holds a value, or returns details
 * anywhere but to the caller (INV-9).
 */

export const DETAILS_KEY_VERSION = 1;
const IV_BYTES = 12;
const MIN_SECRET_LENGTH = 32;
const HKDF_SALT = "hiring-dashboard/new-hire-details";
const HKDF_INFO = "new-hire-details-v1";
const encoder = new TextEncoder();
const decoder = new TextDecoder();

const line = (max: number) => z.string().trim().max(max);
const required = (max: number, message: string) => line(max).min(1, message);

/** D12: preferred name, mailing address, one emergency contact. Nothing else is read. */
export const newHireDetailsSchema = z
  .object({
    preferredName: line(100).default(""),
    address: z.object({
      line1: required(200, "Enter your street address."),
      line2: line(200).default(""),
      city: required(100, "Enter your city."),
      region: required(100, "Enter your state or region."),
      postalCode: required(20, "Enter your postal code."),
    }),
    emergency: z.object({
      name: required(120, "Enter your emergency contact's name."),
      relationship: required(60, "Enter how they are related to you."),
      phone: required(40, "Enter your emergency contact's phone number.").refine((v) => v.replace(/\D/g, "").length >= 7, "Enter a phone number with at least 7 digits."),
    }),
  })
  .strip();

export type NewHireDetails = z.infer<typeof newHireDetailsSchema>;

/** The form's field names, flattened as `address.line1`, for per-field errors. */
export type DetailsFieldErrors = Record<string, string>;

/** Validates form input against the D12 fields only; anything extra is dropped (E08-REQ-43). */
export function parseNewHireDetails(input: unknown): { ok: true; details: NewHireDetails } | { ok: false; errors: DetailsFieldErrors } {
  const parsed = newHireDetailsSchema.safeParse(input);
  if (parsed.success) return { ok: true, details: parsed.data };
  const errors: DetailsFieldErrors = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path.join(".");
    if (!(key in errors)) errors[key] = issue.message;
  }
  return { ok: false, errors };
}

function secretFrom(value: string | undefined): string {
  if (!value || value.length < MIN_SECRET_LENGTH) throw new Error("FILE_LINK_SECRET is not set (at least 32 characters).");
  return value;
}

const keyCache = new Map<string, Promise<CryptoKey>>();

function detailsKey(secret: string): Promise<CryptoKey> {
  let key = keyCache.get(secret);
  if (!key) {
    key = (async () => {
      const base = await crypto.subtle.importKey("raw", encoder.encode(secret), "HKDF", false, ["deriveKey"]);
      return crypto.subtle.deriveKey(
        { name: "HKDF", hash: "SHA-256", salt: encoder.encode(HKDF_SALT), info: encoder.encode(HKDF_INFO) },
        base,
        { name: "AES-GCM", length: 256 },
        false,
        ["encrypt", "decrypt"],
      );
    })();
    keyCache.set(secret, key);
    key.catch(() => keyCache.delete(secret));
  }
  return key;
}

/** Seals the details for one onboarding. Output is `IV || ciphertext+tag`. */
export async function sealDetails(
  details: NewHireDetails,
  onboardingId: string,
  secret: string | undefined = process.env.FILE_LINK_SECRET,
): Promise<Uint8Array<ArrayBuffer>> {
  const key = await detailsKey(secretFrom(secret));
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const body = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: encoder.encode(onboardingId) }, key, encoder.encode(JSON.stringify(details))),
  );
  const out = new Uint8Array(IV_BYTES + body.byteLength);
  out.set(iv, 0);
  out.set(body, IV_BYTES);
  return out;
}

/**
 * Opens a sealed row for the onboarding it was sealed for. Null when it does
 * not open (wrong onboarding, wrong key, altered bytes, or not the D12 shape),
 * never an error that names a value.
 */
export async function openDetails(
  sealed: Uint8Array,
  onboardingId: string,
  secret: string | undefined = process.env.FILE_LINK_SECRET,
): Promise<NewHireDetails | null> {
  if (sealed.byteLength <= IV_BYTES + 16) return null;
  const key = await detailsKey(secretFrom(secret));
  try {
    const iv = sealed.slice(0, IV_BYTES);
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData: encoder.encode(onboardingId) }, key, sealed.slice(IV_BYTES));
    const parsed = newHireDetailsSchema.safeParse(JSON.parse(decoder.decode(plain)));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
