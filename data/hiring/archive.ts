import { and, asc, eq, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import * as z from "zod";
import { NotPermittedError } from "@/data/core/errors";
import { document, person, user } from "@/data/core/schema";
import type { Tx } from "@/data/platform/db";
import { HiringInputError } from "./errors";
import { appendHistoryTx } from "./history";
import { deleteApplicationDataTx, deletePersonIfEmptyTx } from "./purge-delete";
import { type DeletedRows } from "./purge-rows";
import * as schema from "./schema";

/**
 * Archive an applicant added by mistake (story 6.11, E06-REQ-28..33). The flag
 * is on the person: archiving hides the person and every application they
 * have, or later get, from staff lists, counts, search and share links until
 * someone unarchives them. Nothing is deleted and retention is unchanged
 * (E06-REQ-32). Each operation takes an open transaction and checks no
 * permission: callers reach them through `data/access/candidates.ts`.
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

export const ARCHIVED_READ_ONLY = "This candidate is archived. Unarchive them to make changes.";

/**
 * Story 6.11: an archived candidate's profile is read only for messages,
 * steps and moves. Throws `NotPermittedError` (rule `archived`, recorded as a
 * refusal by `withAccess`) when the application's person is archived.
 */
export async function assertNotArchivedTx(tx: Tx, applicationId: string): Promise<void> {
  if (!applicationIdSchema.safeParse(applicationId).success) return;
  const [row] = await tx
    .select({ archivedAt: person.archivedAt })
    .from(schema.application)
    .innerJoin(person, eq(person.id, schema.application.personId))
    .where(eq(schema.application.id, applicationId));
  if (row?.archivedAt) throw new NotPermittedError("archived", ARCHIVED_READ_ONLY);
}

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
 * and when, with an `archived` history entry on each of their applications,
 * and ends their personal applicant links (`replaced_at`).
 * Null when the application is unknown; refused when already archived.
 */
export async function archivePersonTx(tx: Tx, applicationId: string, actorUserId: string): Promise<ArchiveChange | null> {
  const found = await lockPersonOfApplication(tx, applicationId);
  if (!found) return null;
  if (found.person.archivedAt) throw new HiringInputError("already_archived", ALREADY_ARCHIVED);
  const now = new Date();
  await tx.update(person).set({ archivedAt: now, archivedBy: actorUserId, updatedAt: now }).where(eq(person.id, found.person.id));
  // The applicant's personal links end now; unarchiving does not revive them (staff send a new one).
  if (found.applicationIds.length > 0) {
    await tx
      .update(schema.applicantLink)
      .set({ replacedAt: now })
      .where(and(inArray(schema.applicantLink.applicationId, found.applicationIds), isNull(schema.applicantLink.replacedAt)));
  }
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

// ---- Delete permanently (story 6.11 part 2, E06-REQ-34..37) ----

export const DELETE_NAME_MISMATCH = "Type the candidate's name exactly as shown to delete them.";
export const DELETE_ON_HOLD = "A legal hold covers this candidate or one of their roles, so they can't be deleted. Release the hold first.";

/** Names compare trimmed, with inner spaces collapsed, ignoring case. */
const sameName = (a: string, b: string) => a.trim().replace(/\s+/g, " ").toLowerCase() === b.trim().replace(/\s+/g, " ").toLowerCase();

export type PersonDeleted = {
  personId: string;
  applicationCount: number;
  /** Rows deleted, by table name (counts only, E06-REQ-36). */
  rows: Record<string, number>;
  /** Stored files queued in `storage_deletion`. */
  filesQueued: number;
  /** The queued storage keys (`documents/<id>`), to delete right after commit. */
  storageKeys: string[];
  /** Epic 14 (E14-REQ-19): Google event ids of interviews that had not happened yet, to delete right after commit. Never audited. */
  googleEventIds: string[];
};

/**
 * E06-REQ-34, 35: deletes the person the application belongs to, every
 * application of theirs with everything stored for it, their documents and
 * their released holds, reusing the purge's deletion (story 6.7). Locks the
 * person's roles, then their applications, then the person `FOR UPDATE`
 * (roles first as the purge does; a hold being placed on either target
 * waits, or this sees it). Refuses
 * (`NotPermittedError`, rule `legal_hold`) while an active hold covers the
 * person or any of their roles, and (input error) when `confirmName` is not
 * the person's name. Stored files are queued; the caller deletes them after
 * commit. Null when the application is unknown.
 */
export async function deletePersonTx(tx: Tx, applicationId: string, confirmName: string): Promise<PersonDeleted | null> {
  if (!applicationIdSchema.safeParse(applicationId).success) return null;
  const [app] = await tx
    .select({ personId: schema.application.personId })
    .from(schema.application)
    .where(eq(schema.application.id, applicationId));
  if (!app) return null;
  const roleIds = (
    await tx.selectDistinct({ roleId: schema.application.roleId }).from(schema.application).where(eq(schema.application.personId, app.personId))
  ).map((r) => r.roleId);
  await tx.select({ id: schema.role.id }).from(schema.role).where(inArray(schema.role.id, roleIds)).orderBy(asc(schema.role.id)).for("update");
  // Applications before the person, as archive and applicant edits lock them, so none of them deadlocks with this.
  await tx
    .select({ id: schema.application.id })
    .from(schema.application)
    .where(eq(schema.application.personId, app.personId))
    .orderBy(asc(schema.application.id))
    .for("update");
  const [found] = await tx.select({ id: person.id, name: person.name }).from(person).where(eq(person.id, app.personId)).for("update");
  if (!found) return null;
  if (!sameName(confirmName, found.name)) {
    throw new HiringInputError("name_mismatch", DELETE_NAME_MISMATCH, { confirmName: DELETE_NAME_MISMATCH });
  }
  // Read again under the locks: a hand add locks the person before inserting an application.
  const apps = await tx.select({ id: schema.application.id, roleId: schema.application.roleId }).from(schema.application).where(eq(schema.application.personId, found.id));
  const allRoleIds = [...new Set([...roleIds, ...apps.map((a) => a.roleId)])];
  // A role the person joined after our first read: lock it too before the hold check, so a hold
  // placed on it waits for us or is seen. (Out of the usual order; Postgres aborts a deadlock
  // with a rollback, so nothing is half deleted.)
  const extraRoleIds = allRoleIds.filter((id) => !roleIds.includes(id));
  if (extraRoleIds.length > 0) {
    await tx.select({ id: schema.role.id }).from(schema.role).where(inArray(schema.role.id, extraRoleIds)).orderBy(asc(schema.role.id)).for("update");
  }
  const [held] = await tx
    .select({ id: schema.legalHold.id })
    .from(schema.legalHold)
    .where(
      and(
        isNull(schema.legalHold.releasedAt),
        or(eq(schema.legalHold.personId, found.id), allRoleIds.length > 0 ? inArray(schema.legalHold.roleId, allRoleIds) : undefined),
      ),
    )
    .limit(1);
  if (held) throw new NotPermittedError("legal_hold", DELETE_ON_HOLD);

  // Every document this delete may remove: the person's own and any the applications link or report.
  const appIds = apps.map((a) => a.id);
  const candidateDocs = await tx
    .select({ id: document.id, key: document.storageKey })
    .from(document)
    .where(
      or(
        eq(document.personId, found.id),
        appIds.length > 0
          ? sql`${document.id} in (select document_id from application_document where application_id in (${sql.join(
              appIds.map((id) => sql`${id}::uuid`),
              sql`, `,
            )}) union select document_id from assessment_result where document_id is not null and application_id in (${sql.join(
              appIds.map((id) => sql`${id}::uuid`),
              sql`, `,
            )}))`
          : undefined,
      ),
    );
  const total: Omit<PersonDeleted, "personId" | "applicationCount" | "storageKeys" | "googleEventIds"> = { rows: {}, filesQueued: 0 };
  const googleEventIds: string[] = [];
  const add = (part: DeletedRows) => {
    for (const [table, n] of Object.entries(part.rows)) total.rows[table] = (total.rows[table] ?? 0) + n;
    total.filesQueued += part.filesQueued;
  };
  for (const a of apps) {
    const deleted = await deleteApplicationDataTx(tx, a.id);
    if (deleted) {
      add(deleted);
      googleEventIds.push(...deleted.googleEventIds);
    }
  }
  const personResult = await deletePersonIfEmptyTx(tx, found.id);
  // Fail safe: the person must be gone with everything of theirs, or nothing is.
  if (!personResult.deleted) throw new Error("person not deleted");
  add(personResult);
  // The stored files this transaction queued: those of the candidate documents now gone.
  const left = candidateDocs.length
    ? new Set((await tx.select({ id: document.id }).from(document).where(inArray(document.id, candidateDocs.map((d) => d.id)))).map((d) => d.id))
    : new Set<string>();
  const storageKeys = candidateDocs.filter((d) => !left.has(d.id)).map((d) => d.key);
  return { personId: found.id, applicationCount: apps.length, ...total, storageKeys, googleEventIds };
}
