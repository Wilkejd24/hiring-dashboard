// What the role forms send: details, public listing and status change.

import * as z from "zod";
import { CARD_PHOTO_KEYS } from "./card-photos";
import {
  EMPLOYMENT_TYPES,
  LISTING_FIELD_MAX_LENGTH,
  LISTING_HOOK_MAX_LENGTH,
  PAY_UNITS,
  PUBLIC_DESCRIPTION_MAX_LENGTH,
  roleStatuses,
  type EmploymentType,
  type PayUnit,
} from "./model";

export const roleDetailsSchema = z.object({
  title: z
    .string({ error: "Enter a title." })
    .trim()
    .min(1, { error: "Enter a title." })
    .max(120, { error: "Keep the title under 120 characters." }),
  worksWithMinors: z.boolean().default(false),
});
export type RoleDetailsInput = z.infer<typeof roleDetailsSchema>;

const LISTING_MESSAGE = `Keep it under ${LISTING_FIELD_MAX_LENGTH} characters.`;

/** A listing text field: one line, trimmed, blank is null (E11-REQ-05). */
const listingText = z.preprocess(
  (v) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() || null : v),
  z
    .string()
    .max(LISTING_FIELD_MAX_LENGTH, { error: LISTING_MESSAGE })
    // No control or direction-override characters: the text is shown on a public page.
    .regex(/^[^\p{Cc}\p{Cf}]*$/u, { error: "Use letters, numbers and punctuation only." })
    .nullable(),
);

const AMOUNT_MESSAGE = "Enter an amount above $0.";
const PAY_MAX_MESSAGE = "The top of the range can't be below the bottom.";
const PAY_UNIT_MESSAGE = "Choose per hour, week, month or year.";
export const APPLY_BY_MESSAGE = "Choose today or a later date.";
/** `numeric(10,2)` holds up to 99,999,999.99. */
const PAY_AMOUNT_LIMIT = 99_999_999.99;

/** E13-REQ-20: a pay amount in dollars (an optional `$` and thousands commas are fine); blank is null. */
const payAmount = z.preprocess(
  (v) => {
    if (typeof v !== "string") return v;
    const text = v.trim().replace(/^\$\s*/, "").replace(/,/g, "");
    if (text === "") return null;
    return /^\d+(\.\d{1,2})?$/.test(text) ? Number(text) : Number.NaN;
  },
  z.number({ error: AMOUNT_MESSAGE }).gt(0, { error: AMOUNT_MESSAGE }).max(PAY_AMOUNT_LIMIT, { error: AMOUNT_MESSAGE }).nullable(),
);

/** E13-REQ-20: a real calendar date as `YYYY-MM-DD`; blank is null. */
const calendarDate = z.preprocess(
  (v) => (typeof v === "string" ? v.trim() || null : v),
  z
    .string({ error: APPLY_BY_MESSAGE })
    .regex(/^\d{4}-\d{2}-\d{2}$/, { error: APPLY_BY_MESSAGE })
    .refine((d) => new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d, { error: APPLY_BY_MESSAGE })
    .nullable(),
);

export const PROFILE_FILE_MAX_LENGTH = 500;
const PROFILE_FILE_MESSAGE = "Paste the file's full web link, starting with https://.";

/** The candidate profile file's web address: https only, blank is null. */
const profileFile = z.preprocess(
  (v) => (typeof v === "string" ? v.trim() || null : v),
  z
    .string()
    .max(PROFILE_FILE_MAX_LENGTH, { error: `Keep the link to ${PROFILE_FILE_MAX_LENGTH} characters or fewer.` })
    .refine(isHttpsLink, { error: PROFILE_FILE_MESSAGE })
    // As a browser would write it: a response header takes no other letters.
    .transform((v) => new URL(v).href)
    .nullable(),
);

function isHttpsLink(value: string): boolean {
  if (/\s/.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname.includes(".") && !url.username && !url.password;
  } catch {
    return false;
  }
}

const DESCRIPTION_MESSAGE = `Keep the description under ${PUBLIC_DESCRIPTION_MAX_LENGTH.toLocaleString("en-US")} characters.`;

/** E04-REQ-01: the role's public fields (line breaks kept as \n; blank is null), edited on the Setup tab's "Online applications" card. */
export const rolePublicSchema = z
  .object({
    publicDescription: z.preprocess(
      (v) => (typeof v === "string" ? v.replace(/\r\n?/g, "\n").trim() || null : (v ?? null)),
      z.string().max(PUBLIC_DESCRIPTION_MAX_LENGTH, { error: DESCRIPTION_MESSAGE }).nullable(),
    ),
    takesApplications: z.boolean().default(false),
    department: listingText.optional(),
    location: listingText.optional(),
    employmentType: z.preprocess(
      (v) => (typeof v === "string" ? v.trim() || null : v),
      z.enum(EMPLOYMENT_TYPES.map((t) => t.value) as [EmploymentType, ...EmploymentType[]], { error: "Choose one of the listed types." }).nullable(),
    ).optional(),
    listingHook: z.preprocess(
      (v) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() || null : v),
      z
        .string()
        .max(LISTING_HOOK_MAX_LENGTH, { error: `Keep the hook to ${LISTING_HOOK_MAX_LENGTH} characters or fewer.` })
        .regex(/^[^\p{Cc}\p{Cf}]*$/u, { error: "Use letters, numbers and punctuation only." })
        .nullable(),
    ).optional(),
    cardPhoto: z.preprocess(
      (v) => (typeof v === "string" ? v.trim() || null : v),
      z.enum(CARD_PHOTO_KEYS, { error: "Choose one of the listed photos." }).nullable(),
    ).optional(),
    applyBy: calendarDate.optional(),
    profileFile: profileFile.optional(),
    payMin: payAmount.optional(),
    payMax: payAmount.optional(),
    payUnit: z.preprocess(
      (v) => (typeof v === "string" ? v.trim() || null : v),
      z.enum(PAY_UNITS.map((u) => u.value) as [PayUnit, ...PayUnit[]], { error: PAY_UNIT_MESSAGE }).nullable(),
    ).optional(),
  })
  .superRefine((v, ctx) => {
    // The three pay fields are one group: any of them given means the group is replaced (a left-out one is blank).
    if (v.payMin !== undefined || v.payMax !== undefined || v.payUnit !== undefined) {
      const min = v.payMin ?? null;
      const max = v.payMax ?? null;
      const unit = v.payUnit ?? null;
      if (min === null && (max !== null || unit !== null)) ctx.addIssue({ code: "custom", path: ["payMin"], message: AMOUNT_MESSAGE });
      if (min !== null && unit === null) ctx.addIssue({ code: "custom", path: ["payUnit"], message: PAY_UNIT_MESSAGE });
      if (min !== null && max !== null && max < min) ctx.addIssue({ code: "custom", path: ["payMax"], message: PAY_MAX_MESSAGE });
    }
    if (v.takesApplications && !v.publicDescription) {
      ctx.addIssue({
        code: "custom",
        path: ["publicDescription"],
        message: "Write the public description before taking applications online.",
      });
    }
  });
export type RolePublicInput = z.infer<typeof rolePublicSchema>;

const COUNT_MESSAGE = "Enter a whole number, 0 or more.";

export const CLOSE_OUT_REASON_MAX_LENGTH = 500;

export const roleStatusChangeSchema = z.object({
  to: z.enum(roleStatuses, { error: "Choose a status." }),
  /** E02-REQ-49: the one reason every open application is declined with at Filled or Closed. */
  declineReason: z.preprocess(
    (v) => (typeof v === "string" ? v.trim() || undefined : (v ?? undefined)),
    z.string().max(CLOSE_OUT_REASON_MAX_LENGTH, { error: "Keep the reason under 500 characters." }).optional(),
  ),
  attachmentCount: z.preprocess(
    (v) => {
      if (v === null || v === undefined) return undefined;
      if (typeof v !== "string") return v;
      const text = v.trim();
      if (text === "") return undefined;
      // Only plain digits: Number() would also take "0x10" or "1e2".
      return /^\d+$/.test(text) ? Number(text) : Number.NaN;
    },
    z.number({ error: COUNT_MESSAGE }).int({ error: COUNT_MESSAGE }).min(0, { error: COUNT_MESSAGE }).max(100_000, { error: COUNT_MESSAGE }).optional(),
  ),
});
export type RoleStatusChangeInput = z.infer<typeof roleStatusChangeSchema>;
