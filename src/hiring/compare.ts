import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { document, person, user } from "@/src/core/schema";
import type { Tx } from "@/src/platform/db";
import { isQuestionnaireFileSql } from "./questionnaire-file";
import * as schema from "./schema";

/** The reads behind the compare page: one query per kind, whatever the number of candidates. No permission is checked here. */

export async function comparedApplicationsTx(tx: Tx, roleId: string, ids: string[]) {
  return tx
    .select({
      id: schema.application.id,
      personId: person.id,
      name: person.name,
      roleTitle: schema.role.title,
      rating: schema.application.rating,
      outcome: schema.application.outcome,
      stageId: schema.application.stageId,
      setupVersionId: schema.application.setupVersionId,
      formAnswers: schema.applicationFormAnswer.content,
    })
    .from(schema.application)
    .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId))
    .innerJoin(person, eq(person.id, schema.application.personId))
    .leftJoin(schema.applicationFormAnswer, eq(schema.applicationFormAnswer.applicationId, schema.application.id))
    .where(and(eq(schema.application.roleId, roleId), inArray(schema.application.id, ids)));
}

/** Resumes and other files added to the applications (not removed, not questionnaire uploads). */
export async function comparedDocumentsTx(tx: Tx, ids: string[]) {
  return tx
    .select({
      applicationId: schema.applicationDocument.applicationId,
      id: document.id,
      fileName: document.fileName,
      mediaType: document.mediaType,
      sizeBytes: document.sizeBytes,
    })
    .from(schema.applicationDocument)
    .innerJoin(document, eq(document.id, schema.applicationDocument.documentId))
    .where(and(inArray(schema.applicationDocument.applicationId, ids), isNull(document.removedAt), sql`not ${isQuestionnaireFileSql}`))
    .orderBy(asc(document.uploadedAt), asc(document.id));
}

/** Each application's current questionnaire submissions. */
export async function comparedQuestionnairesTx(tx: Tx, ids: string[]) {
  const rows = await tx
    .select({
      applicationId: schema.stepSubmission.applicationId,
      stepId: schema.candidateStep.stepId,
      content: schema.stepSubmission.content,
    })
    .from(schema.stepSubmission)
    .innerJoin(schema.candidateStep, eq(schema.candidateStep.id, schema.stepSubmission.candidateStepId))
    .where(and(inArray(schema.stepSubmission.applicationId, ids), isNull(schema.stepSubmission.supersededAt)))
    .orderBy(asc(schema.stepSubmission.submittedAt), asc(schema.stepSubmission.id));
  return rows.flatMap((r) => (r.content.kind === "questionnaire" ? [{ applicationId: r.applicationId, stepId: r.stepId, answers: r.content.answers }] : []));
}

export async function comparedNotesTx(tx: Tx, ids: string[]) {
  return tx
    .select({
      applicationId: schema.note.applicationId,
      id: schema.note.id,
      authorName: user.name,
      body: schema.note.body,
      createdAt: schema.note.createdAt,
    })
    .from(schema.note)
    .innerJoin(user, eq(user.id, schema.note.authorUserId))
    .where(and(inArray(schema.note.applicationId, ids), isNull(schema.note.parentId)))
    .orderBy(desc(schema.note.createdAt), desc(schema.note.id));
}

/** Marks the not-yet-opened ones as opened, as the profile does; returns which those were. */
export async function markComparedOpenedTx(tx: Tx, ids: string[], userId: string): Promise<Set<string>> {
  const rows = await tx
    .update(schema.application)
    .set({ firstOpenedAt: sql`now()`, firstOpenedBy: userId })
    .where(and(inArray(schema.application.id, ids), isNull(schema.application.firstOpenedAt)))
    .returning({ id: schema.application.id });
  return new Set(rows.map((r) => r.id));
}
