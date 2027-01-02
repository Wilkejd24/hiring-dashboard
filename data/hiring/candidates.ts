import { optionalEmailSchema } from "@/data/core/email";
import { optionalPhoneSchema } from "@/data/core/phone";
import { and, desc, eq, isNull, ne, sql } from "drizzle-orm";
import * as z from "zod";
import { person } from "@/data/core/schema";
import type { Tx } from "@/data/platform/db";
import { endPersonLinksTx } from "./applicant-links";
import { HiringInputError } from "./errors";
import * as schema from "./schema";

/**
 * Applicant and application operations (E02-REQ-07, 10..15, 40, 47, 51, 52).
 * Each takes an open transaction and checks no permission: callers reach them
 * through `data/access/candidates.ts`. An applicant is a Core `person` matched
 * by lowercased email (AD-14).
 */

export const applicationIdSchema = z.uuid();

/** Blank text becomes null; text is trimmed. */
const optionalText = (max: number, message: string) =>
  z.preprocess(
    (v) => (typeof v === "string" ? v.trim() || null : (v ?? null)),
    z.string().max(max, { error: message }).nullable(),
  );

export const candidateSchema = z.object({
  name: z
    .string({ error: "Enter the candidate's name." })
    .trim()
    .min(1, { error: "Enter the candidate's name." })
    .max(120, { error: "Keep the name under 120 characters." }),
  email: optionalEmailSchema,
  phone: optionalPhoneSchema,
  source: optionalText(80, "Keep the source under 80 characters."),
});
export type CandidateInput = z.infer<typeof candidateSchema>;

export type ApplicantUpdate =
  | { changed: true; applicationId: string; personId: string; fields: string[] }
  | { changed: false; applicationId: string; personId: string };

/**
 * E02-REQ-51, 52: edits the applicant's name, email address and phone (shared
 * by all their applications) and this application's source. Refuses an email
 * address that belongs to another person, naming them. Null when unknown.
 */
export async function updateApplicantTx(tx: Tx, applicationId: string, input: CandidateInput): Promise<ApplicantUpdate | null> {
  if (!applicationIdSchema.safeParse(applicationId).success) return null;
  const [app] = await tx
    .select({ id: schema.application.id, personId: schema.application.personId, source: schema.application.source })
    .from(schema.application)
    .where(eq(schema.application.id, applicationId))
    .for("update");
  if (!app) return null;
  const [before] = await tx.select().from(person).where(eq(person.id, app.personId)).for("update");

  if (input.email && input.email !== before.email) {
    const [other] = await tx
      .select({ id: person.id, name: person.name })
      .from(person)
      .where(and(eq(sql`lower(${person.email})`, input.email), ne(person.id, before.id)))
      .limit(1);
    if (other) {
      const [newest] = await tx
        .select({ id: schema.application.id, roleId: schema.application.roleId })
        .from(schema.application)
        .where(eq(schema.application.personId, other.id))
        .orderBy(desc(schema.application.createdAt))
        .limit(1);
      const message = `This email address belongs to ${other.name}.`;
      throw new HiringInputError(
        "email_taken",
        message,
        { email: message },
        newest
          ? { personId: other.id, name: other.name, applicationId: newest.id, roleId: newest.roleId }
          : { personId: other.id, name: other.name },
      );
    }
  }

  const fields: string[] = [];
  if (before.name !== input.name) fields.push("name");
  if (before.email !== input.email) fields.push("email");
  if (before.phone !== input.phone) fields.push("phone");
  if (app.source !== input.source) fields.push("source");
  if (fields.length === 0) return { changed: false, applicationId, personId: before.id };

  const now = new Date();
  if (fields.some((f) => f !== "source")) {
    await tx
      .update(person)
      // Story 15.1: a staff edit of the full name leaves no first/last name from the public form behind that disagrees with it.
      .set({ name: input.name, email: input.email, phone: input.phone, ...(before.name !== input.name ? { firstName: null, lastName: null } : {}), updatedAt: now })
      .where(eq(person.id, before.id));
  }
  // Links sent to the address they had must not outlive it; a first address or a change of case ends nothing.
  if (before.email && before.email.toLowerCase() !== input.email) await endPersonLinksTx(tx, before.id, now);
  if (fields.includes("source")) {
    await tx.update(schema.application).set({ source: input.source, updatedAt: now }).where(eq(schema.application.id, applicationId));
  }
  return { changed: true, applicationId, personId: before.id, fields };
}

/** The person this application belongs to, or null (for refusal records and email conflicts). */
export async function personOfApplicationTx(tx: Tx, applicationId: string): Promise<string | null> {
  if (!applicationIdSchema.safeParse(applicationId).success) return null;
  const [row] = await tx
    .select({ personId: schema.application.personId })
    .from(schema.application)
    .where(eq(schema.application.id, applicationId));
  return row?.personId ?? null;
}

/**
 * Story 9.1 (E09-REQ-02): records the first time a staff user opens an
 * application's profile. Only the first call changes anything; true when this
 * call was the first.
 */
export async function markFirstOpenedTx(tx: Tx, applicationId: string, userId: string): Promise<boolean> {
  const rows = await tx
    .update(schema.application)
    .set({ firstOpenedAt: sql`now()`, firstOpenedBy: userId })
    .where(and(eq(schema.application.id, applicationId), isNull(schema.application.firstOpenedAt)))
    .returning({ id: schema.application.id });
  return rows.length > 0;
}
