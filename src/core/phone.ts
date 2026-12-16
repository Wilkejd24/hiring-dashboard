import * as z from "zod";

/**
 * US phone numbers, in one place. People type or paste anything ("5551234567", "+1 555.123.4567");
 * `formatPhoneInput` shapes it as they type, `normalizePhone` gives the stored E.164 form
 * (+15551234567), and `formatPhone` shows a stored number as (555) 123-4567 everywhere.
 * Pure: no database or browser imports, so forms and the server use the same rules.
 */

export const PHONE_ERROR = "Enter a 10-digit phone number";

/** The 10 national digits of a US number, or null. A leading "1" counts as the country code only after "+" or past 10 digits. */
export function phoneDigits(raw: string): string | null {
  const all = raw.replace(/\D/g, "");
  const national = leadingCountryCode(raw, all) ? all.slice(1) : all;
  return national.length === 10 ? national : null;
}

function leadingCountryCode(raw: string, digits: string): boolean {
  return digits.startsWith("1") && (raw.trim().startsWith("+") || digits.length > 10);
}

/** Live formatting while typing: "5551234567" -> "(555) 123-4567"; partial input stays partial. Extra digits are dropped. */
export function formatPhoneInput(raw: string): string {
  const all = raw.replace(/\D/g, "");
  const national = (leadingCountryCode(raw, all) ? all.slice(1) : all).slice(0, 10);
  if (national.length === 0) return "";
  if (national.length <= 3) return `(${national}`;
  if (national.length <= 6) return `(${national.slice(0, 3)}) ${national.slice(3)}`;
  return `(${national.slice(0, 3)}) ${national.slice(3, 6)}-${national.slice(6)}`;
}

/** The stored form, E.164 (+15551234567), or null when it is not a 10-digit US number. */
export function normalizePhone(raw: string): string | null {
  const digits = phoneDigits(raw);
  return digits ? `+1${digits}` : null;
}

/** How a stored number shows: (555) 123-4567. Text that does not parse (old data) shows as it was saved. */
export function formatPhone(stored: string | null | undefined): string {
  if (!stored) return "";
  const digits = phoneDigits(stored);
  return digits ? formatPhoneInput(digits) : stored;
}

/** The inline message for a typed value, or null when fine. Blank is fine unless `required`. */
export function phoneError(raw: string, required = false): string | null {
  if (raw.trim() === "") return required ? PHONE_ERROR : null;
  return phoneDigits(raw) ? null : PHONE_ERROR;
}

/** Zod, required: blank or not 10 digits fails; passes as E.164. */
export const phoneSchema = z.preprocess(
  (v) => (typeof v === "string" ? normalizePhone(v) : null),
  z.string({ error: PHONE_ERROR }),
);

/** Zod, optional: blank becomes null; anything else must be 10 digits and passes as E.164. */
export const optionalPhoneSchema = z.preprocess(
  (v) => {
    if (typeof v !== "string" || v.trim() === "") return null;
    return normalizePhone(v) ?? v; // the unparsed text then fails the refine below
  },
  z
    .string({ error: PHONE_ERROR })
    .refine((v) => /^\+1\d{10}$/.test(v), { error: PHONE_ERROR })
    .nullable(),
);
