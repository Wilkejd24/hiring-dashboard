/** Email addresses, in one place: trimmed and lowercased, and checked the same way in the browser and on the server. */
import * as z from "zod";

export const EMAIL_ERROR = "Enter a valid email address";

/** One "@", no spaces, and a dot inside the domain (zod's `.email()` alone accepts "a@b"). */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidEmail(raw: string): boolean {
  const email = normalizeEmail(raw);
  return email.length <= 254 && EMAIL_PATTERN.test(email) && z.email().safeParse(email).success;
}

/** The inline message for a typed value, or null when fine. Blank is fine unless `required`. */
export function emailError(raw: string, required = false): string | null {
  if (raw.trim() === "") return required ? EMAIL_ERROR : null;
  return isValidEmail(raw) ? null : EMAIL_ERROR;
}

/** Zod: trims, lowercases, then checks. Non-text input fails with the same message. */
export const emailSchema = z.preprocess(
  (v) => (typeof v === "string" ? normalizeEmail(v) : v),
  z.string({ error: EMAIL_ERROR }).refine(isValidEmail, { error: EMAIL_ERROR }),
);

/** Blank becomes null. */
export const optionalEmailSchema = z.preprocess(
  (v) => (typeof v === "string" ? normalizeEmail(v) || null : (v ?? null)),
  z.string({ error: EMAIL_ERROR }).refine(isValidEmail, { error: EMAIL_ERROR }).nullable(),
);
