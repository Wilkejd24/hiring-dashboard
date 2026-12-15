import { and, desc, eq, inArray, isNull, max } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import * as z from "zod";
import { user } from "@/src/core/schema";
import { notArchivedSql } from "@/src/hiring/archive";
import { applicationIdSchema } from "@/src/hiring/candidates";
import { HiringInputError } from "@/src/hiring/errors";
import { appendHistoryTx } from "@/src/hiring/history";
import * as hiring from "@/src/hiring/schema";
import type { Tx } from "@/src/platform/db";
import { churchDate, CONTACT_MAX_AGE_DAYS, CONTACT_NOTE_MAX_LENGTH, shiftChurchDate, contactWays, daysSince, isStale, type ContactWay } from "./model";
import * as schema from "./schema";

export { daysSince, isStale, NO_CONTACT_DAYS } from "./model";

/**
 * Logged contacts and last contact (E05-REQ-24..31, AD-28, story 5.3). Each
 * `…Tx` operation takes an open transaction and checks no app-role
 * permission: callers reach them through `src/access/`. Last contact is
 * computed on read: there is no stored flag and no scheduled job.
 */

export const FUTURE_CONTACT_DATE = "Choose today or an earlier date.";
export const OLD_CONTACT_DATE = "Choose a date within the last year.";
export const NOTE_TOO_LONG = "Keep the note to 1,000 characters or fewer.";

/** E05-REQ-28, 30: what the Log contact dialog sends. A blank note is null. */
export const contactSchema = z.object({
  contactedOn: z.iso.date({ error: "Choose the date of the contact." }),
  way: z.enum(contactWays, { error: "Choose how you were in touch." }),
  note: z.preprocess(
    (v) => (typeof v === "string" ? v.trim() || null : (v ?? null)),
    z.string().max(CONTACT_NOTE_MAX_LENGTH, { error: NOTE_TOO_LONG }).nullable(),
  ),
  isDecision: z.boolean().default(false),
});
export type ContactInput = z.infer<typeof contactSchema>;

export type ContactLogged = { contactId: string; applicationId: string; roleId: string; way: ContactWay; isDecision: boolean };

/**
 * E05-REQ-28..30: records a contact on any application (an ended one too: a
 * decision call after a decline) and appends `contact_logged` to its history,
 * with the way and no note. A date after today in the church's time zone is
 * refused, and so is one more than 365 days before today. Null when the application is unknown.
 */
export async function logContactTx(tx: Tx, applicationId: string, userId: string, input: ContactInput, now: Date = new Date()): Promise<ContactLogged | null> {
  if (!applicationIdSchema.safeParse(applicationId).success) return null;
  const today = churchDate(now);
  if (input.contactedOn > today) throw new HiringInputError("invalid_input", FUTURE_CONTACT_DATE, { contactedOn: FUTURE_CONTACT_DATE });
  if (input.contactedOn < shiftChurchDate(today, -CONTACT_MAX_AGE_DAYS)) throw new HiringInputError("invalid_input", OLD_CONTACT_DATE, { contactedOn: OLD_CONTACT_DATE });
  const [app] = await tx
    .select({ id: hiring.application.id, roleId: hiring.application.roleId })
    .from(hiring.application)
    .where(eq(hiring.application.id, applicationId))
    .for("update");
  if (!app) return null;
  const contactId = uuidv7();
  await tx.insert(schema.loggedContact).values({
    id: contactId,
    applicationId,
    contactedOn: input.contactedOn,
    way: input.way,
    note: input.note,
    isDecision: input.isDecision,
    loggedBy: userId,
    createdAt: now,
  });
  await appendHistoryTx(tx, { applicationId, actorUserId: userId, kind: "contact_logged", toValue: input.way, subjectId: contactId });
  return { contactId, applicationId, roleId: app.roleId, way: input.way, isDecision: input.isDecision };
}

/** One logged contact as the profile shows it (E05-REQ-29). */
export type ContactItem = {
  id: string;
  contactedOn: string;
  way: ContactWay;
  note: string | null;
  isDecision: boolean;
  loggedByName: string | null;
  createdAt: Date;
};

/** E05-REQ-29: every logged contact on the application, newest first. */
export async function listContactsTx(tx: Tx, applicationId: string): Promise<ContactItem[]> {
  if (!applicationIdSchema.safeParse(applicationId).success) return [];
  return tx
    .select({
      id: schema.loggedContact.id,
      contactedOn: schema.loggedContact.contactedOn,
      way: schema.loggedContact.way,
      note: schema.loggedContact.note,
      isDecision: schema.loggedContact.isDecision,
      loggedByName: user.name,
      createdAt: schema.loggedContact.createdAt,
    })
    .from(schema.loggedContact)
    .leftJoin(user, eq(user.id, schema.loggedContact.loggedBy))
    .where(eq(schema.loggedContact.applicationId, applicationId))
    .orderBy(desc(schema.loggedContact.contactedOn), desc(schema.loggedContact.createdAt), desc(schema.loggedContact.id));
}

/** E05-REQ-24..26: an application's last contact and whether it is flagged. */
export type LastContact = {
  /** The church calendar date of the last contact (`YYYY-MM-DD`). */
  lastContactOn: string;
  /** Calendar days since then, in the church's time zone. */
  daysSinceContact: number;
  /** True when it is flagged: open, in an Open or On Hold role, 14+ days (INV-5). */
  noContact: boolean;
};

type ContactRow = { id: string; roleId: string; roleStatus: string; outcome: string | null; createdAt: Date };

/**
 * AD-28: last contact = the latest of the application's creation, its newest
 * Sent message (Sending and Failed don't count, E05-REQ-31) and its newest
 * logged contact, each as a church calendar date.
 */
async function lastContactOf(tx: Tx, rows: ContactRow[], now: Date): Promise<Map<string, LastContact & ContactRow>> {
  const result = new Map<string, LastContact & ContactRow>();
  if (rows.length === 0) return result;
  const ids = rows.map((r) => r.id);
  // One after the other: a transaction is one connection.
  const sent = await tx
    .select({ applicationId: schema.message.applicationId, at: max(schema.message.sentAt) })
    .from(schema.message)
    .where(and(inArray(schema.message.applicationId, ids), eq(schema.message.status, "sent")))
    .groupBy(schema.message.applicationId);
  const logged = await tx
    .select({ applicationId: schema.loggedContact.applicationId, on: max(schema.loggedContact.contactedOn) })
    .from(schema.loggedContact)
    .where(inArray(schema.loggedContact.applicationId, ids))
    .groupBy(schema.loggedContact.applicationId);
  const sentOn = new Map(sent.filter((s) => s.at).map((s) => [s.applicationId, churchDate(s.at as Date)]));
  const loggedOn = new Map(logged.filter((l) => l.on).map((l) => [l.applicationId, l.on as string]));
  for (const r of rows) {
    // ISO dates compare as text.
    const lastContactOn = [churchDate(r.createdAt), sentOn.get(r.id), loggedOn.get(r.id)].filter((d): d is string => !!d).sort().at(-1)!;
    const daysSinceContact = daysSince(lastContactOn, now);
    result.set(r.id, { ...r, lastContactOn, daysSinceContact, noContact: isStale(daysSinceContact, r.outcome, r.roleStatus) });
  }
  return result;
}

const contactRowColumns = {
  id: hiring.application.id,
  roleId: hiring.application.roleId,
  roleStatus: hiring.role.status,
  outcome: hiring.application.outcome,
  createdAt: hiring.application.createdAt,
};

/** E05-REQ-24..26: last contact for each listed application, by id (unknown ids are left out). */
export async function lastContactByApplicationTx(tx: Tx, applicationIds: string[], now: Date = new Date()): Promise<Map<string, LastContact>> {
  const ids = applicationIds.filter((id) => applicationIdSchema.safeParse(id).success);
  if (ids.length === 0) return new Map();
  const rows = await tx
    .select(contactRowColumns)
    .from(hiring.application)
    .innerJoin(hiring.role, eq(hiring.role.id, hiring.application.roleId))
    .where(inArray(hiring.application.id, ids));
  const full = await lastContactOf(tx, rows, now);
  return new Map([...full].map(([id, c]) => [id, { lastContactOn: c.lastContactOn, daysSinceContact: c.daysSinceContact, noContact: c.noContact }]));
}

/** E05-REQ-27: flagged applications per Open or On Hold role, by role id (absent means 0); archived people are not counted (E06-REQ-28). */
export async function staleCountByRoleTx(tx: Tx, now: Date = new Date()): Promise<Map<string, number>> {
  const rows = await tx
    .select(contactRowColumns)
    .from(hiring.application)
    .innerJoin(hiring.role, eq(hiring.role.id, hiring.application.roleId))
    .where(and(isNull(hiring.application.outcome), inArray(hiring.role.status, ["open", "on_hold"]), notArchivedSql));
  const counts = new Map<string, number>();
  for (const c of (await lastContactOf(tx, rows, now)).values()) {
    if (c.noContact) counts.set(c.roleId, (counts.get(c.roleId) ?? 0) + 1);
  }
  return counts;
}
