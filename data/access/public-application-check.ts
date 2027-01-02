// Checks the fields and files of an application from the public form.

import { checkApplicationFile, checkResultFile } from "@/data/core/document-types";
import { INTAKE_FIELDS, intakeFormSchema } from "@/data/hiring/intake";
import { type PublicRoleDetail } from "@/data/hiring/public-roles";
import { fullName, type IntakeFormInput } from "@/data/hiring/intake-form";
import { answerField, checkAnswers } from "@/data/hiring/answers";
import { assessmentFileField, assessmentKeys, type AssessmentKey } from "@/data/hiring/assessments";
import { checkAssessments, type CheckedAssessment } from "@/data/hiring/assessment-form";
import { type CheckedUpload } from "./stored-files";

export type IntakeRequest = {
  roleId: string;
  /** The form's text fields, by name (INTAKE_FIELDS). */
  fields: Record<string, string>;
  resume: File | null;
  coverLetter: File | null;
  /** E04-REQ-24: the answers to the role's form questions, by field name (`q_<questionId>`). */
  answers?: Record<string, string>;
  /** E04-REQ-25, 34: the assessment fields, by field name (`a_<key>_<field>`). */
  assessments?: Record<string, string>;
  /** E04-REQ-34: a result file per assessment (`a_<key>_file`). */
  resultFiles?: Partial<Record<AssessmentKey, File>>;
  /** The network address (`cf-connecting-ip`), or null when there is none. */
  ip: string | null;
};

type CheckedFile = CheckedUpload & { field: "resume" | "coverLetter" | AssessmentKey };

/** E04-REQ-24: only the answers to the role's current questions; any other `q_` field is ignored. */
function ownAnswers(request: IntakeRequest, job: PublicRoleDetail): Record<string, string> {
  const posted = request.answers ?? {};
  const own = job.formQuestions.map((q) => answerField(q.id));
  // A question's own field, or a row of a video question (`q_<id>_<row>_url`).
  return Object.fromEntries(Object.entries(posted).filter(([key]) => own.some((field) => key === field || key.startsWith(`${field}_`))));
}

/**
 * True when a form-answer field message names a question the submitted form
 * did not have (its questions changed after the page loaded): the form can't
 * show that message, so the applicant is asked to reload.
 */
export function formChanged(fields: Record<string, string>, request: IntakeRequest): boolean {
  const posted = request.answers ?? {};
  return Object.keys(fields).some((k) => k.startsWith("q_") && !Object.hasOwn(posted, k));
}

/** The field names an `intake.refused` event keeps: a video question's row counts as its question (`q_<id>`, AD-15). */
export function refusedFields(fields: Record<string, string>): string[] {
  return [...new Set(Object.keys(fields).map((k) => k.replace(/_\d+_(url|note)$/, "")))].sort();
}

/** Name, email, phone and mailing address, the role's form questions, the assessments, then each file (E04-REQ-05, 06, 24, 25, 34). All field messages at once. */
export async function validate(
  request: IntakeRequest,
  job: PublicRoleDetail,
): Promise<{ input: IntakeFormInput; files: CheckedFile[]; assessments: CheckedAssessment[] } | { fields: Record<string, string> }> {
  const fields: Record<string, string> = {};
  const parsed = intakeFormSchema.safeParse({
    firstName: request.fields[INTAKE_FIELDS.firstName] ?? "",
    lastName: request.fields[INTAKE_FIELDS.lastName] ?? "",
    email: request.fields[INTAKE_FIELDS.email] ?? "",
    phone: request.fields[INTAKE_FIELDS.phone],
    addressLine1: request.fields[INTAKE_FIELDS.addressLine1],
    addressLine2: request.fields[INTAKE_FIELDS.addressLine2],
    addressCity: request.fields[INTAKE_FIELDS.addressCity],
    addressState: request.fields[INTAKE_FIELDS.addressState],
    addressPostalCode: request.fields[INTAKE_FIELDS.addressPostalCode],
    source: request.fields[INTAKE_FIELDS.source],
  });
  if (!parsed.success) {
    for (const issue of parsed.error.issues) fields[String(issue.path[0] ?? "form")] ??= issue.message;
  }
  const answers = checkAnswers(job.formQuestions, ownAnswers(request, job));
  if (!answers.ok) Object.assign(fields, answers.fields);
  const files: CheckedFile[] = [];
  for (const field of ["resume", "coverLetter"] as const) {
    const file = request[field];
    if (!file || file.size === 0) {
      if (field === "resume") fields.resume = "Choose your resume.";
      continue;
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const check = checkApplicationFile(file.name, bytes.byteLength, bytes);
    if (!check.ok) fields[field] = check.message;
    else files.push({ field, fileName: check.fileName, mediaType: check.mediaType, bytes });
  }
  // Story 4.4: the five optional assessments and their result files (PDF, JPEG or PNG, 10 MB).
  const withFile = new Set<AssessmentKey>();
  for (const key of assessmentKeys) {
    const file = request.resultFiles?.[key];
    // Only the browser's empty part for a file input left blank is skipped; a named empty file is refused.
    if (!file || (file.size === 0 && file.name === "")) continue;
    withFile.add(key);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const check = checkResultFile(file.name, bytes.byteLength, bytes);
    if (!check.ok) fields[assessmentFileField(key)] = check.message;
    else files.push({ field: key, fileName: check.fileName, mediaType: check.mediaType, bytes });
  }
  const assessments = checkAssessments(request.assessments ?? {}, withFile);
  if (!assessments.ok) Object.assign(fields, assessments.fields);
  if (!parsed.success || !assessments.ok || Object.keys(fields).length > 0) return { fields };
  return { input: { ...parsed.data, name: fullName(parsed.data.firstName, parsed.data.lastName) }, files, assessments: assessments.results };
}

/** A field message about a file: the resume, the cover letter or a result file. */
export const isFileField = (key: string) => key === "resume" || key === "coverLetter" || key.endsWith("_file");
