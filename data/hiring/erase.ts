import { and, desc, eq, getTableName, inArray, isNotNull, ne, sql } from "drizzle-orm";
import { messageAttachment, message, messageReply } from "@/data/comms/schema";
import { NotPermittedError } from "@/data/core/errors";
import { document, documentText, person } from "@/data/core/schema";
import type { Tx } from "@/data/platform/db";
import { applicationIdSchema } from "./candidates";
import { appendHistoryTx } from "./history";
import { documentIdSchema } from "./documents";
import { HiringInputError } from "./errors";
import { deleteDocumentsTx } from "./purge-delete";
import { isHeldSql } from "./retention";
import * as schema from "./schema";

/**
 * "Erase for good": deletes one removed (or replaced) document and everything
 * that identifies it, for a file that belongs to someone else or should never
 * have been uploaded. Each function takes an open transaction and checks no
 * permission: callers reach them through `data/access/documents.ts` (admins
 * only). The stored file is queued in `storage_deletion` exactly as the purge
 * queues it, so a failed delete is retried.
 */

export const ERASE_ON_HOLD = "A legal hold covers this candidate or role, so nothing can be erased.";
export const ERASE_NOT_REMOVED = "Remove or replace this file first.";
export const ERASE_SENT = "This file went out as an attachment on a message, so it can't be erased.";
export const ERASE_WAITING = "This file is attached to a message that hasn't gone out. Cancel that message first. If it failed to send, it can't be erased.";

/** `application_history.reason` of the `document_removed` entry an erase writes. */
export const ERASED = "erased";
/** What history says in place of an erased file's name. */
export const ERASED_FILE_NAME = "an erased file";

/**
 * Every table with a foreign key to `document`, each handled below. The guard
 * test in `tests/integration/erase-document.test.ts` fails when a new one appears.
 */
export const ERASE_HANDLED_TABLES: readonly string[] = [
  documentText,
  schema.applicationDocument,
  schema.assessmentResult,
  schema.onboardingTask,
  schema.stepSubmission,
  messageAttachment,
].map((t) => getTableName(t));

export type RemovedDocument = { id: string; fileName: string; removedAt: Date };

/** The application's removed and replaced files, newest first. */
export async function listRemovedDocumentsTx(tx: Tx, applicationId: string): Promise<RemovedDocument[]> {
  if (!applicationIdSchema.safeParse(applicationId).success) return [];
  const rows = await tx
    .select({ id: document.id, fileName: document.fileName, removedAt: document.removedAt })
    .from(schema.applicationDocument)
    .innerJoin(document, eq(document.id, schema.applicationDocument.documentId))
    .where(and(eq(schema.applicationDocument.applicationId, applicationId), isNotNull(document.removedAt)))
    .orderBy(desc(document.removedAt), desc(document.id));
  return rows.map((r) => ({ ...r, removedAt: r.removedAt! }));
}

export type ErasedDocument = { documentId: string; applicationId: string; personId: string; storageKeys: string[] };

/** Null when the document is unknown (or already erased). */
export async function eraseDocumentTx(tx: Tx, documentId: string, actorUserId: string): Promise<ErasedDocument | null> {
  if (!documentIdSchema.safeParse(documentId).success) return null;
  const [found] = await tx
    .select({ applicationId: schema.application.id, roleId: schema.application.roleId, personId: schema.application.personId })
    .from(schema.applicationDocument)
    .innerJoin(schema.application, eq(schema.application.id, schema.applicationDocument.applicationId))
    .where(eq(schema.applicationDocument.documentId, documentId));
  if (!found) return null;
  // The purge's lock order (role, application, person), so a hold being placed is waited for and then seen.
  await tx.select({ id: schema.role.id }).from(schema.role).where(eq(schema.role.id, found.roleId)).for("update");
  await tx.select({ id: schema.application.id }).from(schema.application).where(eq(schema.application.id, found.applicationId)).for("update");
  await tx.select({ id: person.id }).from(person).where(eq(person.id, found.personId)).for("update");
  const [doc] = await tx
    .select({ fileName: document.fileName, storageKey: document.storageKey, removedAt: document.removedAt })
    .from(document)
    .where(eq(document.id, documentId))
    .for("update");
  if (!doc) return null;
  if (!doc.removedAt) throw new HiringInputError("not_removed", ERASE_NOT_REMOVED);
  const [held] = await tx
    .select({ id: schema.application.id })
    .from(schema.application)
    .where(and(eq(schema.application.id, found.applicationId), isHeldSql));
  if (held) throw new NotPermittedError("legal_hold", ERASE_ON_HOLD);

  // A message keeps what went out, or what is still waiting to. A cancelled one never goes, so its attachment row goes.
  const inUse = await tx
    .select({ status: message.status })
    .from(messageAttachment)
    .innerJoin(message, eq(message.id, messageAttachment.messageId))
    .where(and(eq(messageAttachment.documentId, documentId), ne(message.status, "cancelled")));
  if (inUse.some((m) => m.status === "sent")) throw new HiringInputError("in_use", ERASE_SENT);
  if (inUse.length > 0) throw new HiringInputError("in_use", ERASE_WAITING);
  await tx.delete(messageAttachment).where(eq(messageAttachment.documentId, documentId));

  // Results, checklist uploads and staff-recorded answers stay, without the file.
  await tx.update(schema.assessmentResult).set({ documentId: null }).where(eq(schema.assessmentResult.documentId, documentId));
  await tx.update(schema.onboardingTask).set({ documentId: null }).where(eq(schema.onboardingTask.documentId, documentId));
  await tx.update(schema.stepSubmission).set({ documentId: null }).where(eq(schema.stepSubmission.documentId, documentId));

  // An emailed reply lists the files that came with it, by name: this one leaves the list.
  await tx
    .update(messageReply)
    .set({
      files: sql`coalesce((select jsonb_agg(f.value order by f.ordinality) from jsonb_array_elements(${messageReply.files}) with ordinality f
        where f.value->>'documentId' is distinct from ${documentId}), '[]'::jsonb)`,
    })
    .where(and(eq(messageReply.applicationId, found.applicationId), sql`${messageReply.files} @> ${JSON.stringify([{ documentId }])}::jsonb`));

  // History keeps what happened and when, without the name. A replacement names the old file under the new one's id.
  const history = schema.applicationHistory;
  const ofApplication = eq(history.applicationId, found.applicationId);
  await tx
    .update(history)
    .set({ toValue: ERASED_FILE_NAME })
    .where(and(ofApplication, eq(history.kind, "document_added"), eq(history.subjectId, documentId)));
  await tx
    .update(history)
    .set({ fromValue: ERASED_FILE_NAME })
    .where(
      and(
        ofApplication,
        inArray(history.kind, ["document_added", "document_removed"]),
        sql`((${history.kind} = 'document_removed' and ${history.subjectId} = ${documentId})
          or (${history.kind} = 'document_added' and ${history.fromValue} = ${doc.fileName}))`,
      ),
    );

  await tx.delete(schema.applicationDocument).where(eq(schema.applicationDocument.documentId, documentId));
  await deleteDocumentsTx(tx, [documentId]);
  await appendHistoryTx(tx, { applicationId: found.applicationId, actorUserId, kind: "document_removed", reason: ERASED, subjectId: documentId });
  return { documentId, applicationId: found.applicationId, personId: found.personId, storageKeys: [doc.storageKey] };
}
