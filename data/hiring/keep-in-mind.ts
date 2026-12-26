import { asc, desc, eq, inArray, isNull } from "drizzle-orm";
import * as z from "zod";
import { person, user } from "@/data/core/schema";
import type { Tx } from "@/data/platform/db";
import { applicationIdSchema } from "./candidates";
import { HiringInputError } from "./errors";
import type { ApplicationOutcome } from "./model";
import { applicationRetentionRowsTx, isKeptHired, type RetentionRow } from "./retention";
import * as schema from "./schema";

/**
 * Story 16.8: the keep-in-mind list. Each operation takes an open transaction
 * and checks no permission: callers reach them through
 * `data/access/keep-in-mind.ts`. A mark is on the person and changes no
 * retention date; the list shows when each person's record will be deleted.
 */

export const KEEP_NOTE_MAX = 300;

export const keepSchema = z.object({
  note: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? null : (v ?? null)),
    z.string().trim().max(KEEP_NOTE_MAX, { error: "Keep the note to 300 characters or fewer." }).nullable(),
  ),
});

export const ARCHIVED_NOT_KEPT = "This candidate is archived. Unarchive them first.";

/** When the person's whole record goes: with the last of their applications. */
export type RecordFate =
  | { kind: "dated"; on: Date }
  | { kind: "on_hold" }
  | { kind: "kept_hired" }
  | { kind: "application_open" }
  | { kind: "role_open" }
  /** No date, for a reason that lies in a role the viewer can't see. */
  | { kind: "undated" };

/** Pure: the fate to show when some applications are hidden. The date is the true one, but no hidden application is hinted at. */
export function shownFate(all: RetentionRow[], seen: RetentionRow[]): RecordFate {
  const fate = recordFate(all);
  return fate.kind === "dated" || fate.kind === recordFate(seen).kind ? fate : { kind: "undated" };
}

/** Pure: the fate of a person from their applications' retention rows. */
export function recordFate(rows: RetentionRow[]): RecordFate {
  if (rows.some((r) => r.held)) return { kind: "on_hold" };
  if (rows.some((r) => isKeptHired(r))) return { kind: "kept_hired" };
  if (rows.some((r) => r.outcome === null)) return { kind: "application_open" };
  if (rows.length === 0 || rows.some((r) => r.purgeOn === null)) return { kind: "role_open" };
  return { kind: "dated", on: new Date(Math.max(...rows.map((r) => r.purgeOn!.getTime()))) };
}

export type PersonRef = { personId: string; archived: boolean };

export async function personRefOfApplicationTx(tx: Tx, applicationId: string): Promise<PersonRef | null> {
  if (!applicationIdSchema.safeParse(applicationId).success) return null;
  // Locks the person, so a purge or a permanent delete can't pass between this and the change.
  const [app] = await tx.select({ personId: schema.application.personId }).from(schema.application).where(eq(schema.application.id, applicationId));
  if (!app) return null;
  const [found] = await tx.select({ archivedAt: person.archivedAt }).from(person).where(eq(person.id, app.personId)).for("update");
  return found ? { personId: app.personId, archived: found.archivedAt !== null } : null;
}

/** Marks the person, or changes the note of an existing mark. */
export async function keepInMindTx(tx: Tx, applicationId: string, userId: string, note: string | null): Promise<{ personId: string; added: boolean } | null> {
  const ref = await personRefOfApplicationTx(tx, applicationId);
  if (!ref) return null;
  if (ref.archived) throw new HiringInputError("person_archived", ARCHIVED_NOT_KEPT);
  const [existing] = await tx.select({ personId: schema.keepInMind.personId }).from(schema.keepInMind).where(eq(schema.keepInMind.personId, ref.personId));
  await tx
    .insert(schema.keepInMind)
    .values({ personId: ref.personId, note, addedBy: userId })
    .onConflictDoUpdate({ target: schema.keepInMind.personId, set: { note } });
  return { personId: ref.personId, added: !existing };
}

/** Removes the mark. Null when there was none. */
export async function removeKeepInMindTx(tx: Tx, personId: string): Promise<{ personId: string } | null> {
  if (!applicationIdSchema.safeParse(personId).success) return null;
  const rows = await tx.delete(schema.keepInMind).where(eq(schema.keepInMind.personId, personId)).returning({ personId: schema.keepInMind.personId });
  return rows[0] ?? null;
}

/** The person's mark for their profile, or null when they are not on the list. */
export async function keepInMindOfTx(tx: Tx, personId: string): Promise<{ note: string | null } | null> {
  const [row] = await tx.select({ note: schema.keepInMind.note }).from(schema.keepInMind).where(eq(schema.keepInMind.personId, personId));
  return row ?? null;
}

export type KeptApplication = { applicationId: string; roleId: string; roleTitle: string; outcome: ApplicationOutcome | null };

export type KeptPerson = {
  personId: string;
  name: string;
  note: string | null;
  addedAt: Date;
  addedByName: string | null;
  /** Newest first. */
  applications: KeptApplication[];
  fate: RecordFate;
};

/**
 * Everyone on the list, newest mark first. Archived people are left out
 * (E06-REQ-28). `sees` hides applications the viewer may not see, and a person
 * with none left; the deletion date still counts every application (`shownFate`).
 */
export async function listKeptTx(tx: Tx, sees: (roleId: string) => boolean): Promise<KeptPerson[]> {
  const marks = await tx
    .select({
      personId: schema.keepInMind.personId,
      name: person.name,
      note: schema.keepInMind.note,
      addedAt: schema.keepInMind.addedAt,
      addedByName: user.name,
    })
    .from(schema.keepInMind)
    .innerJoin(person, eq(person.id, schema.keepInMind.personId))
    .leftJoin(user, eq(user.id, schema.keepInMind.addedBy))
    .where(isNull(person.archivedAt))
    .orderBy(desc(schema.keepInMind.addedAt), asc(person.name));
  if (marks.length === 0) return [];
  const apps = await tx
    .select({
      applicationId: schema.application.id,
      personId: schema.application.personId,
      roleId: schema.role.id,
      roleTitle: schema.role.title,
      outcome: schema.application.outcome,
    })
    .from(schema.application)
    .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId))
    .where(inArray(schema.application.personId, marks.map((m) => m.personId)))
    .orderBy(desc(schema.application.createdAt), desc(schema.application.id));
  const retention = new Map((await applicationRetentionRowsTx(tx, apps.map((a) => a.applicationId))).map((r) => [r.id, r]));
  return marks.flatMap((m) => {
    const own = apps.filter((a) => a.personId === m.personId);
    const seen = own.filter((a) => sees(a.roleId));
    if (seen.length === 0) return [];
    return {
      ...m,
      applications: seen.map(({ applicationId, roleId, roleTitle, outcome }) => ({ applicationId, roleId, roleTitle, outcome })),
      fate: shownFate(
        own.flatMap((a) => retention.get(a.applicationId) ?? []),
        seen.flatMap((a) => retention.get(a.applicationId) ?? []),
      ),
    };
  });
}
