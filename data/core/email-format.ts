/**
 * How an email address is checked while typing and on the server. No library imports: browser components import
 * this file, so they do not carry the schema library that `./email` (the server's schemas) needs.
 */

/** zod's own `z.email()` pattern, written out (tests/integration/client-bundle.test.ts holds the two equal). */
export const ZOD_EMAIL =
  /^(?:[A-Za-z0-9_'+\-]+\.)*[A-Za-z0-9_'+\-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9\-]*\.)+[A-Za-z]{2,}$/;

export const EMAIL_ERROR = "Enter a valid email address";

/** One "@", no spaces, and a dot inside the domain (zod's `.email()` alone accepts "a@b"). */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidEmail(raw: string): boolean {
  const email = normalizeEmail(raw);
  return email.length <= 254 && EMAIL_PATTERN.test(email) && ZOD_EMAIL.test(email);
}

/** The inline message for a typed value, or null when fine. Blank is fine unless `required`. */
export function emailError(raw: string, required = false): string | null {
  if (raw.trim() === "") return required ? EMAIL_ERROR : null;
  return isValidEmail(raw) ? null : EMAIL_ERROR;
}
