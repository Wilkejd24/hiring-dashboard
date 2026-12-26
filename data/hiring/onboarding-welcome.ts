// The welcome details and what Send welcome needs.

import { and, eq } from "drizzle-orm";
import * as z from "zod";
import type { Tx } from "@/data/platform/db";
import { HiringInputError } from "./errors";
import { person, user } from "@/data/core/schema";
import { ASSIGNEE_GONE } from "./onboarding-template-model";
import { ONBOARDING_NOT_ACTIVE } from "./onboarding-model";
import { NOTE_MAX } from "./hire-page-model";
import * as schema from "./schema";
import { type LockedOnboarding, lockByApplication } from "./onboarding-lock";

// ---------------------------------------------------------------------------------------------------------------------
// Story 8.5: the welcome details (E08-REQ-33) and what Send welcome needs.
// ---------------------------------------------------------------------------------------------------------------------

export const PLACE_MAX = 300;
export const BRING_MAX = 1000;
export const SCHEDULE_MAX = 10;
export const SCHEDULE_TITLE_MAX = 120;

const TIME = z.string().trim().regex(/^([01]\d|2[0-3]):[0-5]\d$/, { error: "Enter a time like 9:00." });
const emptyToNull = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : v);

const staffPick = z.preprocess(emptyToNull, z.uuid({ error: "Choose a staff member." }).nullish()).transform((v) => v ?? null);

/** E08-REQ-33: arrival time, place, contact person, what to bring and up to 10 schedule items. Every part is optional. */
export const welcomeDetailsSchema = z.object({
  arrivalTime: z.preprocess(emptyToNull, TIME.nullish()).transform((v) => v ?? null),
  place: z
    .string()
    .trim()
    .max(PLACE_MAX, { error: `Keep the place to ${PLACE_MAX} characters or fewer.` })
    .nullish()
    .transform((v) => v || null),
  contactUserId: staffPick,
  note: z
    .string()
    .trim()
    .max(NOTE_MAX, { error: `Keep the note to ${NOTE_MAX} characters or fewer.` })
    .nullish()
    .transform((v) => v || null),
  noteFromUserId: staffPick,
  buddyUserId: staffPick,
  supervisorUserId: staffPick,
  bring: z
    .string()
    .trim()
    .max(BRING_MAX, { error: `Keep this to ${BRING_MAX.toLocaleString("en-US")} characters or fewer.` })
    .nullish()
    .transform((v) => v || null),
  schedule: z
    .array(
      z.object({
        time: TIME,
        title: z
          .string({ error: "Enter a title." })
          .trim()
          .min(1, { error: "Enter a title." })
          .max(SCHEDULE_TITLE_MAX, { error: `Keep the title to ${SCHEDULE_TITLE_MAX} characters or fewer.` })
          .refine((v) => !/[\r\n]/.test(v), { error: "Keep the title on one line." }),
      }),
      { error: "Check the schedule." },
    )
    .max(SCHEDULE_MAX, { error: `Add at most ${SCHEDULE_MAX} items.` })
    .default([]),
}).superRefine((w, ctx) => {
  if (w.note && !w.noteFromUserId) ctx.addIssue({ code: "custom", path: ["noteFromUserId"], message: "Choose who the note is from." });
});
export type WelcomeDetailsInput = z.output<typeof welcomeDetailsSchema>;

export type WelcomeSaved = { applicationId: string; roleId: string; onboardingId: string };

/** The welcome can be edited and sent while the onboarding is not cancelled (any role status, E08-REQ-56). */
async function lockForWelcome(tx: Tx, applicationId: string): Promise<LockedOnboarding | null> {
  const ob = await lockByApplication(tx, applicationId);
  if (!ob) return null;
  if (ob.outcome !== "hired") throw new HiringInputError("not_hired", "Only a hired application has onboarding.");
  if (ob.status === "cancelled") throw new HiringInputError("onboarding_not_active", ONBOARDING_NOT_ACTIVE);
  return ob;
}

/** E08-REQ-33: keeps the welcome details. Schedule items are kept in time order. */
export async function saveWelcomeDetailsTx(tx: Tx, applicationId: string, _actorUserId: string, input: WelcomeDetailsInput): Promise<WelcomeSaved | null> {
  const ob = await lockForWelcome(tx, applicationId);
  if (!ob) return null;
  const { contactUserId, noteFromUserId, buddyUserId, supervisorUserId } = input;
  for (const [field, id] of Object.entries({ contactUserId, noteFromUserId, buddyUserId, supervisorUserId })) {
    if (!id) continue;
    const [u] = await tx.select({ id: user.id }).from(user).where(and(eq(user.id, id), eq(user.active, true)));
    if (!u) throw new HiringInputError("invalid_input", "Check the highlighted fields.", { [field]: ASSIGNEE_GONE });
  }
  const schedule = [...input.schedule].sort((a, b) => a.time.localeCompare(b.time));
  await tx
    .update(schema.onboarding)
    .set({ arrivalTime: input.arrivalTime, place: input.place, contactUserId, bring: input.bring, schedule, note: input.note, noteFromUserId, buddyUserId, supervisorUserId, updatedAt: new Date() })
    .where(eq(schema.onboarding.id, ob.id));
  return { applicationId, roleId: ob.roleId, onboardingId: ob.id };
}

export type WelcomeSendContext = { onboardingId: string; welcomeSentAt: Date | null; roleId: string; roleTitle: string; personName: string; startDate: string; senderName: string };

/** What the Welcome email is filled from. Refuses a cancelled or missing onboarding. Null for an unknown application. */
export async function welcomeSendContextTx(tx: Tx, applicationId: string, senderUserId: string): Promise<WelcomeSendContext | null> {
  const ob = await lockForWelcome(tx, applicationId);
  if (!ob) return null;
  const [row] = await tx
    .select({ roleTitle: schema.role.title, personName: person.name })
    .from(schema.application)
    .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId))
    .innerJoin(person, eq(person.id, schema.application.personId))
    .where(eq(schema.application.id, applicationId));
  const [sender] = await tx.select({ name: user.name }).from(user).where(eq(user.id, senderUserId));
  return { onboardingId: ob.id, welcomeSentAt: ob.welcomeSentAt, roleId: ob.roleId, roleTitle: row.roleTitle, personName: row.personName, startDate: ob.startDate, senderName: sender?.name ?? "" };
}

/** Records that the welcome went out (the message itself is recorded by comms). */
export async function markWelcomeSentTx(tx: Tx, onboardingId: string, at: Date = new Date()): Promise<void> {
  await tx.update(schema.onboarding).set({ welcomeSentAt: at, updatedAt: at }).where(eq(schema.onboarding.id, onboardingId));
}
