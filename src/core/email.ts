/** Email addresses, in one place: trimmed and lowercased, and checked the same way in the browser and on the server. */
import * as z from "zod";
import { EMAIL_ERROR, isValidEmail, normalizeEmail } from "./email-format";
export * from "./email-format";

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
