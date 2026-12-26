import * as z from "zod";
import { PHONE_ERROR, normalizePhone } from "./phone-format";
export * from "./phone-format";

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
