import { and, desc, eq, isNull, sql, inArray } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { document, user } from "@/data/core/schema";
import type { Tx } from "@/data/platform/db";
import { assessmentLabel, type AssessmentFields, type AssessmentKey, type AssessmentSource } from "./assessments";
import { type CheckedAssessment } from "./assessment-form";
import { HiringInputError } from "./errors";
import { appendHistoryTx } from "./history";
import * as schema from "./schema";

/**
 * Assessment results (E04-REQ-34..36, AD-E4-7). Each operation takes an open
 * transaction and checks no permission: `data/access/public.ts` (the form),
 * `data/access/steps.ts` (the step, through the applicant gate) and
 * `data/access/assessments.ts` (staff, through `withAccess`) reach them. A
 * correction supersedes the live result of the same assessment; nothing is
 * edited or deleted.
 */

export type NewResult = CheckedAssessment & { documentId: string | null };

export type RecordedResult = { resultId: string; assessment: AssessmentKey; supersededCount: number; documentId: string | null };

/** The history label of a result: the assessment's label, "Other (<name>)" for Other. */
export function historyLabel(r: Pick<NewResult, "assessment" | "otherName">): string {
  return r.assessment === "other" ? `Other (${r.otherName ?? ""})` : assessmentLabel(r.assessment);
}

/**
 * Stores each result for the application and supersedes the live result of
 * the same assessment (for "Other", the same name, ignoring case). Staff
 * results (`recordedBy` set) write history `assessment_recorded` with the
 * result's label in `to_value` (history is purgeable applicant data, not
 * audit); the form's and the step's are covered by `applied` and
 * `step_submitted`.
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
    const sameOther = r.assessment === "other" ? sql`lower(${schema.assessmentResult.otherName}) = lower(${r.otherName ?? ""})` : undefined;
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
    out.push(await insertResultTx(tx, applicationId, r, source, recordedBy, now, superseded.length));
  }
  return out;
}

async function insertResultTx(
  tx: Tx,
  applicationId: string,
  r: NewResult,
  source: AssessmentSource,
  recordedBy: string | null,
  now: Date,
  supersededCount: number,
): Promise<RecordedResult> {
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
    await appendHistoryTx(tx, { applicationId, actorUserId: recordedBy, kind: "assessment_recorded", toValue: historyLabel(r), subjectId: resultId });
  }
  return { resultId, assessment: r.assessment, supersededCount, documentId: r.documentId };
}

/**
 * E04-REQ-35: a staff correction of one live result, by id: that row is
 * superseded (whatever the new "Other" name) and its file carries over to
 * the new row. HiringInputError `not_live` when the id is not a live result
 * of this application of the same assessment.
 */
export async function correctResultTx(
  tx: Tx,
  applicationId: string,
  correctsId: string,
  r: CheckedAssessment,
  recordedBy: string,
  now: Date = new Date(),
): Promise<RecordedResult> {
  const [old] = await tx
    .update(schema.assessmentResult)
    .set({ supersededAt: now })
    .where(
      and(
        eq(schema.assessmentResult.id, correctsId),
        eq(schema.assessmentResult.applicationId, applicationId),
        eq(schema.assessmentResult.assessment, r.assessment),
        isNull(schema.assessmentResult.supersededAt),
      ),
    )
    .returning({ documentId: schema.assessmentResult.documentId });
  if (!old) throw new HiringInputError("not_live", "This result was changed since you opened it. Reload the page.");
  return insertResultTx(tx, applicationId, { ...r, documentId: old.documentId }, "staff", recordedBy, now, 1);
}

/** E04-REQ-34: before an assessments step's results are recorded, every live result from an earlier step submission is superseded (Ask again). */
export async function supersedeStepResultsTx(tx: Tx, applicationId: string, now: Date = new Date()): Promise<number> {
  const rows = await tx
    .update(schema.assessmentResult)
    .set({ supersededAt: now })
    .where(and(eq(schema.assessmentResult.applicationId, applicationId), eq(schema.assessmentResult.source, "step"), isNull(schema.assessmentResult.supersededAt)))
    .returning({ id: schema.assessmentResult.id });
  return rows.length;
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
  document: { id: string; fileName: string; mediaType: string; sizeBytes: number } | null;
};

/** Every result of the application, newest first (live and superseded). */
export async function resultsOfApplicationTx(tx: Tx, applicationId: string): Promise<ResultView[]> {
  return resultsOfApplicationsTx(tx, [applicationId]);
}

/** The same for several applications at once (the compare page). */
export async function resultsOfApplicationsTx(tx: Tx, applicationIds: string[]): Promise<(ResultView & { applicationId: string })[]> {
  const rows = await tx
    .select({
      id: schema.assessmentResult.id,
      applicationId: schema.assessmentResult.applicationId,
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
      mediaType: document.mediaType,
      sizeBytes: document.sizeBytes,
      removedAt: document.removedAt,
    })
    .from(schema.assessmentResult)
    .leftJoin(user, eq(user.id, schema.assessmentResult.recordedBy))
    .leftJoin(document, eq(document.id, schema.assessmentResult.documentId))
    .where(inArray(schema.assessmentResult.applicationId, applicationIds))
    .orderBy(desc(schema.assessmentResult.recordedAt), desc(schema.assessmentResult.id));
  return rows.map(({ documentId, fileName, mediaType, sizeBytes, removedAt, ...r }) => ({
    ...r,
    document: documentId && fileName && mediaType && sizeBytes !== null && !removedAt ? { id: documentId, fileName, mediaType, sizeBytes } : null,
  }));
}

/** The results a step submission recorded, in the order recorded. */
export async function resultsByIdTx(tx: Tx, applicationId: string, ids: string[]): Promise<ResultView[]> {
  if (ids.length === 0) return [];
  const all = await resultsOfApplicationTx(tx, applicationId);
  return ids.map((id) => all.find((r) => r.id === id)).filter((r): r is ResultView => Boolean(r));
}
