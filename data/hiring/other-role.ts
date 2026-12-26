import { and, asc, eq, inArray, isNull, not } from "drizzle-orm";
import { isQuestionnaireFileSql } from "./questionnaire-file";
import { v7 as uuidv7 } from "uuid";
import * as z from "zod";
import { document, documentText, person } from "@/data/core/schema";
import type { Tx } from "@/data/platform/db";
import { applicationIdSchema } from "./candidates";
import { storageKeyFor } from "./documents";
import { HiringInputError } from "./errors";
import { appendHistoryTx } from "./history";
import { acceptsCandidates, roleStatusLabel } from "./model";
import { reasonField, setOutcomeTx } from "./moves";
import { currentVersionTx } from "./roles";
import * as schema from "./schema";

/**
 * Story 16.8: "Add to another role". A second application for the same person,
 * in the first stage of the other role's current setup, with the chosen things
 * copied to it. Votes, ratings, feedback, the writeup, messages, interviews,
 * steps and onboarding never carry over. The original application stays as it
 * is unless the caller also ends it (recorded as Withdrew: no message is owed).
 * No permission checks: callers go through `data/access/other-role.ts`.
 */

export const otherRoleSchema = z.object({
  roleId: z.uuid({ error: "Choose a role." }),
  reason: reasonField,
  files: z.boolean().default(false),
  answers: z.boolean().default(false),
  notes: z.boolean().default(false),
  endOriginal: z.boolean().default(false),
});
export type OtherRoleInput = z.infer<typeof otherRoleSchema>;

export const ALREADY_IN_ROLE = "This person already has an application for that role.";
export const ARCHIVED_NOT_ADDED = "This candidate is archived. Unarchive them first.";

/** A file of the original application and where its copy goes. */
export type FileCopy = { fromDocumentId: string; fromKey: string; toDocumentId: string; toKey: string; mediaType: string; size: number };

export type OtherRoleSource = {
  personId: string;
  roleId: string;
  ended: boolean;
  files: number;
  answers: boolean;
  notes: number;
  /** Every role the person has an application for, with that application. */
  inRoles: Record<string, string>;
};

/** What the dialog needs to know about the application being copied. Null when unknown. */
export async function otherRoleSourceTx(tx: Tx, applicationId: string): Promise<OtherRoleSource | null> {
  if (!applicationIdSchema.safeParse(applicationId).success) return null;
  const [app] = await tx
    .select({
      personId: schema.application.personId,
      roleId: schema.application.roleId,
      outcome: schema.application.outcome,
      archivedAt: person.archivedAt,
      contactPhone: schema.application.contactPhone,
      addressLine1: schema.application.addressLine1,
      addressCity: schema.application.addressCity,
    })
    .from(schema.application)
    .innerJoin(person, eq(person.id, schema.application.personId))
    .where(eq(schema.application.id, applicationId));
  if (!app) return null;
  if (app.archivedAt) throw new HiringInputError("person_archived", ARCHIVED_NOT_ADDED);
  const files = await filesOfTx(tx, applicationId);
  const [answers] = await tx
    .select({ id: schema.applicationFormAnswer.applicationId })
    .from(schema.applicationFormAnswer)
    .where(eq(schema.applicationFormAnswer.applicationId, applicationId));
  const notes = await tx.select({ id: schema.note.id }).from(schema.note).where(eq(schema.note.applicationId, applicationId));
  const own = await tx
    .select({ id: schema.application.id, roleId: schema.application.roleId })
    .from(schema.application)
    .where(eq(schema.application.personId, app.personId));
  return {
    personId: app.personId,
    roleId: app.roleId,
    ended: app.outcome !== null,
    files: files.length,
    answers: Boolean(answers || app.contactPhone || app.addressLine1 || app.addressCity),
    notes: notes.length,
    inRoles: Object.fromEntries(own.map((a) => [a.roleId, a.id])),
  };
}

/** The application's documents that are not removed. A questionnaire answers this role's step, so it stays here. */
export async function filesOfTx(tx: Tx, applicationId: string) {
  return tx
    .select({ id: document.id, key: document.storageKey, mediaType: document.mediaType, size: document.sizeBytes })
    .from(schema.applicationDocument)
    .innerJoin(document, eq(document.id, schema.applicationDocument.documentId))
    .where(and(eq(schema.applicationDocument.applicationId, applicationId), isNull(document.removedAt), not(isQuestionnaireFileSql)))
    .orderBy(asc(document.uploadedAt), asc(document.id));
}

/** New ids and storage keys for the files to copy: each copy is its own document, so purging one never takes the other's file. */
export async function planFileCopiesTx(tx: Tx, applicationId: string): Promise<FileCopy[]> {
  return (await filesOfTx(tx, applicationId)).map((f) => {
    const id = uuidv7();
    return { fromDocumentId: f.id, fromKey: f.key, toDocumentId: id, toKey: storageKeyFor(id), mediaType: f.mediaType, size: f.size };
  });
}

export type AddedToRole = {
  applicationId: string;
  roleId: string;
  personId: string;
  fromApplicationId: string;
  fromRoleId: string;
  documents: number;
  notes: number;
  answers: boolean;
  ended: boolean;
  /** Copied documents whose text still has to be read. */
  pendingText: string[];
};

/**
 * Creates the new application and copies the chosen things. `copies` are files
 * already written to storage under their new keys. Null when the application or
 * the role is unknown.
 */
export async function addToRoleTx(
  tx: Tx,
  applicationId: string,
  actorUserId: string,
  input: OtherRoleInput,
  copies: FileCopy[],
): Promise<AddedToRole | null> {
  const [ref] = await tx
    .select({ roleId: schema.application.roleId, personId: schema.application.personId })
    .from(schema.application)
    .where(eq(schema.application.id, applicationId));
  if (!ref) return null;
  // Lock order: roles (by id), application, person, as moves, hand adds and the purge take them.
  await tx
    .select({ id: schema.role.id })
    .from(schema.role)
    .where(inArray(schema.role.id, [ref.roleId, input.roleId]))
    .orderBy(asc(schema.role.id))
    .for("update");
  const [source] = await tx.select().from(schema.application).where(eq(schema.application.id, applicationId)).for("update");
  const [who] = await tx.select({ archivedAt: person.archivedAt }).from(person).where(eq(person.id, ref.personId)).for("update");
  const [role] = await tx
    .select({ title: schema.role.title, status: schema.role.status, limited: schema.role.limitedToTeam })
    .from(schema.role)
    .where(eq(schema.role.id, input.roleId));
  if (!source || !who || !role) return null;
  if (who.archivedAt) throw new HiringInputError("person_archived", ARCHIVED_NOT_ADDED);
  if (!acceptsCandidates(role.status)) {
    const message = role.status === "draft" ? "Open the role to add candidates." : `This role is ${roleStatusLabel(role.status)}, so candidates can't be added.`;
    throw new HiringInputError("role_not_accepting", message, undefined, { status: role.status });
  }
  const [there] = await tx
    .select({ id: schema.application.id })
    .from(schema.application)
    .where(and(eq(schema.application.roleId, input.roleId), eq(schema.application.personId, source.personId)));
  if (there) throw new HiringInputError("duplicate_application", ALREADY_IN_ROLE, { roleId: ALREADY_IN_ROLE }, { applicationId: there.id, roleId: input.roleId });
  const [from] = await tx
    .select({ title: schema.role.title, limited: schema.role.limitedToTeam })
    .from(schema.role)
    .where(eq(schema.role.id, source.roleId));
  // Each history is read by its own role's team, who may not know of a limited role: it is not named.
  const fromWords = from.limited ? "From another role" : `From ${from.title}`;
  const toWords = role.limited ? "Added to another role" : `Added to ${role.title}`;

  const version = await currentVersionTx(tx, input.roleId);
  const stageId = version.definition.stages[0].id;
  const id = uuidv7();
  const now = new Date();
  await tx.insert(schema.application).values({
    id,
    roleId: input.roleId,
    personId: source.personId,
    setupVersionId: version.id,
    stageId,
    origin: "added",
    source: source.source,
    // What the person gave on the application form comes with the answers.
    ...(input.answers
      ? {
          contactPhone: source.contactPhone,
          addressLine1: source.addressLine1,
          addressLine2: source.addressLine2,
          addressCity: source.addressCity,
          addressState: source.addressState,
          addressPostalCode: source.addressPostalCode,
        }
      : {}),
    createdBy: actorUserId,
    createdAt: now,
    updatedAt: now,
  });
  await appendHistoryTx(tx, { applicationId: id, actorUserId, kind: "added", toValue: stageId, reason: `${fromWords}: ${input.reason}` });

  let documents = 0;
  const pendingText: string[] = [];
  if (input.files && copies.length > 0) {
    const originals = await tx.select().from(document).where(inArray(document.id, copies.map((c) => c.fromDocumentId)));
    const texts = await tx.select().from(documentText).where(inArray(documentText.documentId, copies.map((c) => c.fromDocumentId)));
    for (const copy of copies) {
      const original = originals.find((d) => d.id === copy.fromDocumentId && d.removedAt === null);
      if (!original) continue;
      await tx.insert(document).values({ ...original, id: copy.toDocumentId, personId: source.personId, storageKey: copy.toKey });
      await tx.insert(schema.applicationDocument).values({ documentId: copy.toDocumentId, applicationId: id });
      const text = texts.find((t) => t.documentId === copy.fromDocumentId);
      if (text) {
        // `search` is generated by the database, so it is left out.
        const { search, ...rest } = text;
        void search;
        await tx.insert(documentText).values({ ...rest, documentId: copy.toDocumentId });
        if (text.status === "pending") pendingText.push(copy.toDocumentId);
      }
      await appendHistoryTx(tx, { applicationId: id, actorUserId, kind: "document_added", toValue: original.fileName, subjectId: copy.toDocumentId });
      documents++;
    }
  }

  let answers = false;
  if (input.answers) {
    const [found] = await tx.select().from(schema.applicationFormAnswer).where(eq(schema.applicationFormAnswer.applicationId, applicationId));
    if (found) {
      await tx.insert(schema.applicationFormAnswer).values({ applicationId: id, content: found.content, createdAt: found.createdAt });
      answers = true;
    }
  }

  let notes = 0;
  if (input.notes) {
    const found = await tx.select().from(schema.note).where(eq(schema.note.applicationId, applicationId)).orderBy(asc(schema.note.createdAt));
    // Replies go with their notes (Epic 16 story 7), so notes first; mentions are not copied and nobody is notified.
    const copies = new Map(found.map((n) => [n.id, uuidv7()]));
    for (const n of [...found.filter((x) => !x.parentId), ...found.filter((x) => x.parentId)]) {
      // The author and dates stay, so the note reads as theirs.
      await tx.insert(schema.note).values({ id: copies.get(n.id)!, applicationId: id, parentId: n.parentId ? copies.get(n.parentId)! : null, authorUserId: n.authorUserId, body: n.body, createdAt: n.createdAt, updatedAt: n.updatedAt });
      notes++;
    }
  }

  let ended = false;
  if (input.endOriginal && source.outcome === null) {
    await setOutcomeTx(tx, applicationId, actorUserId, "withdrew", `${toWords}: ${input.reason}`.slice(0, 1000));
    ended = true;
  }
  return {
    applicationId: id,
    roleId: input.roleId,
    personId: source.personId,
    fromApplicationId: applicationId,
    fromRoleId: source.roleId,
    documents,
    notes,
    answers,
    ended,
    pendingText,
  };
}
