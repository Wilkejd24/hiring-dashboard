import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { document, user } from "@/src/core/schema";
import type { Tx } from "@/src/platform/db";
import type { AssessmentFields, AssessmentKey, AssessmentSource, CheckedAssessment } from "./assessments";
import { appendHistoryTx } from "./history";
import * as schema from "./schema";

/**
 * Assessment results (E04-REQ-34..36, AD-E4-7). Each operation takes an open
 * transaction and checks no permission: `src/access/public.ts` (the form),
 * `src/access/steps.ts` (the step, through the applicant gate) and
 * `src/access/assessments.ts` (staff, through `withAccess`) reach them. A
 * correction supersedes the live result of the same assessment; nothing is
 * edited or deleted.
 */

export type NewResult = CheckedAssessment & { documentId: string | null };

export type RecordedResult = { resultId: string; assessment: AssessmentKey; supersededCount: number; documentId: string | null };

/**
 * Stores each result for the application and supersedes the live result of
 * the same assessment (for "Other", the same name, ignoring case). Staff
 * results (`recordedBy` set) write history `assessment_recorded`; the form's
 * and the step's are covered by `applied` and `step_submitted`.
 */
export async function recordResultsTx(
  tx: Tx,
  applicationId: string,
  results: NewResult[],
  source: AssessmentSource,
  recordedBy: string | null,
  now: Date = new Date(),
): Promise<RecordedResult[]> {
  const out: RecordedResult[] = [];
  for (const r of results) {
    const sameOther =
      r.assessment === "other"
        ? r.otherName === null
          ? isNull(schema.assessmentResult.otherName)
          : sql`lower(${schema.assessmentResult.otherName}) = lower(${r.otherName})`
        : undefined;
    const superseded = await tx
      .update(schema.assessmentResult)
      .set({ supersededAt: now })
      .where(
        and(
          eq(schema.assessmentResult.applicationId, applicationId),
          eq(schema.assessmentResult.assessment, r.assessment),
          isNull(schema.assessmentResult.supersededAt),
          sameOther,
        ),
      )
      .returning({ id: schema.assessmentResult.id });
    const resultId = uuidv7();
    await tx.insert(schema.assessmentResult).values({
      id: resultId,
      applicationId,
      assessment: r.assessment,
      otherName: r.assessment === "other" ? r.otherName : null,
      fields: r.fields,
      notes: r.notes,
      documentId: r.documentId,
      source,
      recordedBy,
      recordedAt: now,
      supersededAt: null,
    });
    if (recordedBy) {
      await appendHistoryTx(tx, { applicationId, actorUserId: recordedBy, kind: "assessment_recorded", toValue: r.assessment, subjectId: resultId });
    }
    out.push({ resultId, assessment: r.assessment, supersededCount: superseded.length, documentId: r.documentId });
  }
  return out;
}

/** One result as the profile shows it (E04-REQ-36). */
export type ResultView = {
  id: string;
  assessment: AssessmentKey;
  otherName: string | null;
  fields: AssessmentFields;
  notes: string | null;
  source: AssessmentSource;
  recordedAt: Date;
  supersededAt: Date | null;
  recordedByName: string | null;
  /** The result file, while it is not removed from the profile. */
  document: { id: string; fileName: string } | null;
};

/** Every result of the application, newest first (live and superseded). */
export async function resultsOfApplicationTx(tx: Tx, applicationId: string): Promise<ResultView[]> {
  const rows = await tx
    .select({
      id: schema.assessmentResult.id,
      assessment: schema.assessmentResult.assessment,
      otherName: schema.assessmentResult.otherName,
      fields: schema.assessmentResult.fields,
      notes: schema.assessmentResult.notes,
      source: schema.assessmentResult.source,
      recordedAt: schema.assessmentResult.recordedAt,
      supersededAt: schema.assessmentResult.supersededAt,
      recordedByName: user.name,
      documentId: document.id,
      fileName: document.fileName,
      removedAt: document.removedAt,
    })
    .from(schema.assessmentResult)
    .leftJoin(user, eq(user.id, schema.assessmentResult.recordedBy))
    .leftJoin(document, eq(document.id, schema.assessmentResult.documentId))
    .where(eq(schema.assessmentResult.applicationId, applicationId))
    .orderBy(desc(schema.assessmentResult.recordedAt), desc(schema.assessmentResult.id));
  return rows.map(({ documentId, fileName, removedAt, ...r }) => ({
    ...r,
    document: documentId && fileName && !removedAt ? { id: documentId, fileName } : null,
  }));
}

/** The results a step submission recorded, in the order recorded. */
export async function resultsByIdTx(tx: Tx, applicationId: string, ids: string[]): Promise<ResultView[]> {
  if (ids.length === 0) return [];
  const all = await resultsOfApplicationTx(tx, applicationId);
  return ids.map((id) => all.find((r) => r.id === id)).filter((r): r is ResultView => Boolean(r));
}
