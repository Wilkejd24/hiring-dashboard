import { eq } from "drizzle-orm";
import type { Tx } from "@/data/platform/db";
import { addCandidateTx, type AddedCandidate } from "./candidate-add";
import { attachDocumentTx, type StoredFile } from "./documents";
import type { IntakeFormInput } from "./intake-form";
import { person as personTable } from "@/data/core/schema";
import { recordResultsTx } from "./assessment-results";
import type { CheckedAssessment } from "./assessment-form";
import { attachResultFilesTx, type StoredResultFile } from "./step-submit";
import { openOnApplyTx } from "./step-sending";
import { saveFormAnswersTx } from "./form-answers";
import * as schema from "./schema";
import { sourceLabel } from "./sources";

export * from "./intake-form";

/**
 * Public application intake (E04-REQ-02, 03, 08..13, AD-E4-3, AD-E4-4). Each
 * operation takes an open transaction and checks nothing about the caller:
 * `data/access/public.ts` runs them behind the public gate. The intake never
 * updates an existing person (D5): `addCandidateTx` links by email only.
 */

/** A file already checked and stored under `storageKey`, to attach in the intake transaction. */
export type StoredIntakeFile = StoredFile;

export type SubmittedApplication = AddedCandidate & {
  documentIds: string[];
  /** E04-REQ-24: how many form questions the application's version asked. */
  formQuestionCount: number;
  /** E04-REQ-27: how many steps opened on apply. */
  openStepCount: number;
  /** E04-REQ-34 (story 4.4): assessment results recorded from the form, and result files attached. */
  assessmentCount: number;
  resultFileCount: number;
};

/** E04-REQ-25, 34: the form's checked assessments and their stored result files. */
export type IntakeAssessments = { results: CheckedAssessment[]; files: StoredResultFile[] };

/**
 * E04-REQ-08, 09: creates (or links, never updates) the person and an
 * Applied application in the role's first stage on its current setup
 * version, attaches the stored files as documents (no uploader), stores the
 * answers to the version's form questions, opens its "open right after
 * applying" steps (story 4.3) and records the form's assessments with their
 * result files (story 4.4). Null
 * when the role is unknown. Throws HiringInputError `role_not_accepting`
 * when the role is not listed and `duplicate_application` for a repeat.
 */
export async function submitApplicationTx(
  tx: Tx,
  roleId: string,
  input: IntakeFormInput,
  files: StoredIntakeFile[],
  answers: Record<string, string> = {},
  assessments: IntakeAssessments = { results: [], files: [] },
): Promise<SubmittedApplication | null> {
  const added = await addCandidateTx(
    tx,
    roleId,
    { name: input.name, email: input.email, phone: input.phone, source: sourceLabel(input.source) },
    { origin: "applied", actorUserId: null, allowSamePerson: true },
  );
  if (!added) return null;
  // Story 15.1: first and last name on a person this form created (an existing person is never changed).
  if (!added.samePerson) {
    await tx.update(personTable).set({ firstName: input.firstName, lastName: input.lastName }).where(eq(personTable.id, added.personId));
  }
  // Story 15.1: the mailing address as given on this application (applicant data, purged with it).
  await tx
    .update(schema.application)
    .set({
      contactPhone: input.phone,
      addressLine1: input.addressLine1,
      addressLine2: input.addressLine2,
      addressCity: input.addressCity,
      addressState: input.addressState,
      addressPostalCode: input.addressPostalCode,
    })
    .where(eq(schema.application.id, added.applicationId));
  const documentIds: string[] = [];
  for (const file of files) {
    const attached = await attachDocumentTx(tx, { ...file, applicationId: added.applicationId, actorUserId: null });
    if (!attached) throw new Error("intake: the new application vanished");
    documentIds.push(attached.documentId);
  }
  // Story 4.3: the form answers and the open-on-apply steps, against the application's own version.
  const [version] = await tx
    .select({ definition: schema.roleSetupVersion.definition })
    .from(schema.roleSetupVersion)
    .where(eq(schema.roleSetupVersion.id, added.setupVersionId));
  const now = new Date();
  const formQuestionCount = await saveFormAnswersTx(tx, added.applicationId, version.definition, answers, now);
  const openStepCount = await openOnApplyTx(tx, added.applicationId, version.definition, now);
  // Story 4.4: the assessments filled in on the form (source `form`), each result file attached as a document.
  const resultDocuments = await attachResultFilesTx(tx, added.applicationId, assessments.files);
  documentIds.push(...resultDocuments.values());
  const recorded = await recordResultsTx(
    tx,
    added.applicationId,
    assessments.results.map((r) => ({ ...r, documentId: resultDocuments.get(r.assessment) ?? null })),
    "form",
    null,
    now,
  );
  return {
    ...added,
    documentIds,
    formQuestionCount,
    openStepCount,
    assessmentCount: recorded.length,
    resultFileCount: resultDocuments.size,
  };
}
