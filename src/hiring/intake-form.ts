import * as z from "zod";
import { US_STATE_CODES } from "@/src/core/us-states";

/**
 * The public application form's fields (E04-REQ-05, D4): one schema for the
 * apply page and the intake route. Pure: no database, safe in client components.
 */

/** The form's field names, as the apply page posts them. */
export const INTAKE_FIELDS = {
  /** Story 15.1 (hiring manager, 2026-12-16): first and last name, collected separately. */
  firstName: "firstName",
  lastName: "lastName",
  email: "email",
  phone: "phone",
  /** Story 15.1: the mailing address (US), all required but the second line. */
  addressLine1: "addressLine1",
  addressLine2: "addressLine2",
  addressCity: "addressCity",
  addressState: "addressState",
  addressPostalCode: "addressPostalCode",
  resume: "resume",
  coverLetter: "coverLetter",
  /** E13-REQ-03: where the applicant came from (a hidden field). Never `website`: that is the honeypot. */
  source: "source",
  /** The honeypot: hidden from people, left empty by them (E04-REQ-12). */
  honeypot: "website",
  /** When the page loaded (ms since epoch), for the counter-metric's time bucket. */
  startedAt: "startedAt",
  /** Turnstile's widget posts its token under this name. */
  turnstile: "cf-turnstile-response",
} as const;

/** AD-E4-3: the whole request, every file and the form, may weigh at most 30 MiB; checked before parsing. */
export const MAX_INTAKE_BYTES = 31_457_280;
/** The answer when a request's files add up to more than MAX_INTAKE_BYTES (server 413 and the browser's own check). */
export const BODY_TOO_LARGE = "Your files add up to more than 30 MB. Send fewer or smaller files.";
/** Room left for the form's text fields when the browser adds up the files. */
export const FORM_TEXT_ALLOWANCE = 262_144;
/** The browser's check before sending: the files' total size, with room for the text fields. */
export function filesTooLarge(data: FormData): boolean {
  let total = 0;
  for (const value of data.values()) if (typeof value !== "string") total += value.size;
  return total + FORM_TEXT_ALLOWANCE > MAX_INTAKE_BYTES;
}
/** AD-E4-3 (story 4.4): the resume, a cover letter and one result file for each of the five assessments. */
export const MAX_INTAKE_FILES = 7;

const optionalText = (max: number, message: string) =>
  z.preprocess(
    (v) => (typeof v === "string" ? v.trim() || null : (v ?? null)),
    z.string().max(max, { error: message }).nullable(),
  );

const requiredText = (max: number, empty: string, tooLong: string) =>
  z.preprocess(
    (v) => (typeof v === "string" ? v.trim() : ""),
    z.string().min(1, { error: empty }).max(max, { error: tooLong }),
  );

export const intakeFormSchema = z.object({
  firstName: requiredText(60, "Enter your first name.", "Keep your first name under 60 characters."),
  lastName: requiredText(60, "Enter your last name.", "Keep your last name under 60 characters."),
  email: z.preprocess(
    (v) => (typeof v === "string" ? v.trim().toLowerCase() : v),
    z.email({ error: "Enter a valid email address." }).max(254, { error: "Enter a valid email address." }),
  ),
  /** Story 15.1: required on the public form; at least 10 digits (a US number with its area code). */
  phone: z.preprocess(
    (v) => (typeof v === "string" ? v.trim() : ""),
    z
      .string()
      .min(1, { error: "Enter your phone number." })
      .max(40, { error: "Keep the phone number under 40 characters." })
      .refine((v) => v.replace(/\D/g, "").length >= 10, { error: "Enter your phone number with its area code." }),
  ),
  addressLine1: requiredText(120, "Enter your street address.", "Keep the street address under 120 characters."),
  addressLine2: optionalText(120, "Keep this line under 120 characters."),
  addressCity: requiredText(80, "Enter your city.", "Keep the city under 80 characters."),
  addressState: z.preprocess(
    (v) => (typeof v === "string" ? v.trim().toUpperCase() : ""),
    z.string().refine((v) => US_STATE_CODES.has(v), { error: "Choose your state." }),
  ),
  addressPostalCode: z.preprocess(
    (v) => (typeof v === "string" ? v.trim() : ""),
    z.string().regex(/^\d{5}(-\d{4})?$/, { error: "Enter a 5-digit ZIP code." }),
  ),
  /** E13-REQ-05: never refuses; `sourceLabel` cleans it, and anything that is not text is dropped. */
  source: z.preprocess((v) => (typeof v === "string" ? v : undefined), z.string().optional()),
});
/** The checked form, with the full name the rest of the app uses ("First Last"). */
export type IntakeFormInput = z.infer<typeof intakeFormSchema> & { name: string };
export function fullName(firstName: string, lastName: string): string {
  return `${firstName} ${lastName}`.replace(/\s+/g, " ").trim();
}

/** Counter-metric (AD-E4-3): only the bucket of time from page load to submit is kept. */
export const elapsedBuckets = ["<5m", "5-15m", "15-30m", ">30m", "unknown"] as const;
export type ElapsedBucket = (typeof elapsedBuckets)[number];

export function elapsedBucket(startedAt: unknown, now: Date): ElapsedBucket {
  const started = typeof startedAt === "string" && /^\d{1,15}$/.test(startedAt) ? Number(startedAt) : Number.NaN;
  const ms = now.getTime() - started;
  if (!Number.isFinite(ms) || ms < 0 || ms > 7 * 24 * 60 * 60 * 1000) return "unknown";
  const minutes = ms / 60_000;
  if (minutes < 5) return "<5m";
  if (minutes < 15) return "5-15m";
  if (minutes < 30) return "15-30m";
  return ">30m";
}

/** E04-REQ-07: who sees the application and how long it is kept. */
export const PRIVACY_NOTICE =
  "The hiring manager and the church staff and committees who take part in this hire (interviewers, the personnel committee and the consistory) see your application. We use it only for this hire and keep it for at least one year after the role is filled or closed.";

/** E04-REQ-11: the one confirmation for every accepted submission. */
export const INTAKE_CONFIRMATION = "Thanks — check your email.";
