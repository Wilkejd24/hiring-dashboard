import { asc, eq, sql, type SQL } from "drizzle-orm";
import * as z from "zod";
import { person, user } from "@/src/core/schema";
import type { Tx } from "@/src/platform/db";
import { HiringInputError } from "./errors";
import { appendHistoryTx } from "./history";
import * as schema from "./schema";

/**
 * Archive an applicant added by mistake (story 6.11, E06-REQ-28..33). The flag
 * is on the person: archiving hides the person and every application they
 * have, or later get, from staff lists, counts, search and share links until
 * someone unarchives them. Nothing is deleted and retention is unchanged
 * (E06-REQ-32). Each operation takes an open transaction and checks no
 * permission: callers reach them through `src/access/candidates.ts`.
 */

export const ALREADY_ARCHIVED = "This candidate is already archived.";
export const NOT_ARCHIVED = "This candidate isn't archived.";

/**
 * True for an `application` row whose person is not archived. For queries that
 * do not join `person`; the subquery's own alias keeps it apart from an outer
 * `person`. Use the unaliased `application` table with it.
 */
export const notArchivedSql: SQL<boolean> = sql<boolean>`not exists (select 1 from person ap
  where ap.id = ${schema.application.personId} and ap.archived_at is not null)`;

/** When and by whom the person was archived; null while not archived. */
export type ArchiveState = { at: Date; byName: string | null } | null;

export type ArchiveChange = { personId: string; applicationId: string; applicationIds: string[] };

const applicationIdSchema = z.uuid();

async function lockPersonOfApplication(tx: Tx, applicationId: string) {
  if (!applicationIdSchema.safeParse(applicationId).success) return null;
  const [app] = await tx
    .select({ personId: schema.application.personId })
    .from(schema.application)
    .where(eq(schema.application.id, applicationId));
  if (!app) return null;
  // Lock order application, then person (as `updateApplicantTx` does): the
  // history inserts below need a key-share lock on each application, so take
  // it first, or an applicant edit holding an application could deadlock with us.
  await tx
    .select({ id: schema.application.id })
    .from(schema.application)
    .where(eq(schema.application.personId, app.personId))
    .orderBy(asc(schema.application.id))
    .for("key share");
  const [row] = await tx
    .select({ id: person.id, archivedAt: person.archivedAt })
    .from(person)
    .where(eq(person.id, app.personId))
    .for("update");
  if (!row) return null;
  // Read again under the person lock: a hand add locks the person before inserting an application.
  const apps = await tx
    .select({ id: schema.application.id })
    .from(schema.application)
    .where(eq(schema.application.personId, row.id))
    .orderBy(asc(schema.application.createdAt), asc(schema.application.id));
  return { person: row, applicationIds: apps.map((a) => a.id) };
}

/**
 * E06-REQ-28: archives the person the application belongs to, recording who
 * and when, with an `archived` history entry on each of their applications.
 * Null when the application is unknown; refused when already archived.
 */
export async function archivePersonTx(tx: Tx, applicationId: string, actorUserId: string): Promise<ArchiveChange | null> {
  const found = await lockPersonOfApplication(tx, applicationId);
  if (!found) return null;
  if (found.person.archivedAt) throw new HiringInputError("already_archived", ALREADY_ARCHIVED);
  const now = new Date();
  await tx.update(person).set({ archivedAt: now, archivedBy: actorUserId, updatedAt: now }).where(eq(person.id, found.person.id));
  for (const id of found.applicationIds) await appendHistoryTx(tx, { applicationId: id, actorUserId, kind: "archived" });
  return { personId: found.person.id, applicationId, applicationIds: found.applicationIds };
}

/** E06-REQ-31: unarchives the person, with an `unarchived` history entry on each application. */
export async function unarchivePersonTx(tx: Tx, applicationId: string, actorUserId: string): Promise<ArchiveChange | null> {
  const found = await lockPersonOfApplication(tx, applicationId);
  if (!found) return null;
  if (!found.person.archivedAt) throw new HiringInputError("not_archived", NOT_ARCHIVED);
  const now = new Date();
  await tx.update(person).set({ archivedAt: null, archivedBy: null, updatedAt: now }).where(eq(person.id, found.person.id));
  for (const id of found.applicationIds) await appendHistoryTx(tx, { applicationId: id, actorUserId, kind: "unarchived" });
  return { personId: found.person.id, applicationId, applicationIds: found.applicationIds };
}

/** E06-REQ-30: the person's archive state for the profile banner. */
export async function archiveStateTx(tx: Tx, personId: string): Promise<ArchiveState> {
  const [row] = await tx
    .select({ at: person.archivedAt, byName: user.name })
    .from(person)
    .leftJoin(user, eq(user.id, person.archivedBy))
    .where(eq(person.id, personId));
  return row?.at ? { at: row.at, byName: row.byName } : null;
}
