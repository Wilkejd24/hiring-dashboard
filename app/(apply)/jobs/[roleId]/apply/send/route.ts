import { submitApplication, type IntakeBody } from "@/data/access/public";
import { extractDocumentText } from "@/data/access/text-extraction";
import { errorFields } from "@/data/core/log";
import { ASSESSMENT_FIELD, assessmentFileField, assessmentKeys, MAX_ASSESSMENT_FIELDS, TOO_MANY_ASSESSMENT_FIELDS, type AssessmentKey } from "@/data/hiring/assessments";
import { BODY_TOO_LARGE, INTAKE_FIELDS, MAX_INTAKE_BYTES, MAX_INTAKE_FILES } from "@/data/hiring/intake-form";
import { runAfterResponse } from "@/data/http/after-response";
import { isSameOrigin } from "@/data/http/same-origin";

export const dynamic = "force-dynamic";

const json = (body: IntakeBody, status: number) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

const fail = (status: number, code: string, message: string) => json({ ok: false, error: { code, message } }, status);

const TEXT_FIELDS = [
  INTAKE_FIELDS.firstName,
  INTAKE_FIELDS.lastName,
  INTAKE_FIELDS.email,
  INTAKE_FIELDS.phone,
  INTAKE_FIELDS.addressLine1,
  INTAKE_FIELDS.addressLine2,
  INTAKE_FIELDS.addressCity,
  INTAKE_FIELDS.addressState,
  INTAKE_FIELDS.addressPostalCode,
  INTAKE_FIELDS.source,
  INTAKE_FIELDS.honeypot,
  INTAKE_FIELDS.startedAt,
  INTAKE_FIELDS.turnstile,
] as const;

/**
 * E04-REQ-24: form answers are posted as `q_<questionId>`, and the rows of a
 * video question as `q_<questionId>_<row>_url` and `_note`. Only fields named
 * like that with a UUID are kept here; `submitApplication` keeps only the
 * role's current questions, so extra fields can't push out real answers.
 */
const ANSWER_FIELD = /^q_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(_[0-9]{1,4}_(url|note))?$/;

const fileOf = (form: FormData, key: string): File | null => {
  const value = form.get(key);
  return value instanceof File ? value : null;
};

/**
 * POST /jobs/<roleId>/apply/send (E04-REQ-05..13, AD-E4-3; moved in story 15.1): the public application
 * form, one multipart request. Cheapest checks first: same-origin (403), a
 * declared length up to 30 MiB (411, 413), then the parse; the rest is
 * `submitApplication` (honeypot → role listed → Turnstile → fields and files →
 * rate limits → store → save). Answers 200 `{ok: true}` for a new, repeat, honeypot or
 * rate-limited submission; 400 for invalid input or a failed bot check; 404
 * when the role isn't taking applications; 503 when Turnstile or file storage
 * is unavailable. Saved documents' text is read after
 * the answer. Nothing here logs the request's content (E04-REQ-40).
 */
export async function POST(request: Request, { params }: { params: Promise<{ roleId: string }> }): Promise<Response> {
  if (!isSameOrigin(request)) return fail(403, "forbidden", "Apply from the role's page.");
  const lengthHeader = request.headers.get("content-length");
  if (lengthHeader === null || !/^\d+$/.test(lengthHeader.trim())) return fail(411, "length_required", "Send the form with its size.");
  if (Number(lengthHeader) > MAX_INTAKE_BYTES) return fail(413, "too_large", BODY_TOO_LARGE);

  const { roleId } = await params;
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail(400, "invalid_input", "Check the form and try again.");
  }
  const fields: Record<string, string> = {};
  for (const key of TEXT_FIELDS) {
    const value = form.get(key);
    if (typeof value === "string") fields[key] = value;
  }
  // AD-E4-3 (story 4.4): at most 7 files: the resume, a cover letter and one result file per assessment.
  if ([...form.values()].filter((v) => v instanceof File).length > MAX_INTAKE_FILES) {
    return fail(400, "too_many_files", "Send at most one resume, one cover letter or CV and one file per assessment.");
  }
  const answers: Record<string, string> = {};
  const assessments: Record<string, string> = {};
  for (const [key, value] of form.entries()) {
    if (typeof value !== "string") continue;
    if (ANSWER_FIELD.test(key) && !Object.hasOwn(answers, key)) answers[key] = value;
    else if (ASSESSMENT_FIELD.test(key) && !Object.hasOwn(assessments, key)) {
      if (Object.keys(assessments).length >= MAX_ASSESSMENT_FIELDS) return fail(400, "too_many_fields", TOO_MANY_ASSESSMENT_FIELDS);
      assessments[key] = value;
    }
  }
  const resultFiles: Partial<Record<AssessmentKey, File>> = {};
  for (const key of assessmentKeys) {
    const file = fileOf(form, assessmentFileField(key));
    if (file) resultFiles[key] = file;
  }

  try {
    const answer = await submitApplication({
      roleId,
      fields,
      resume: fileOf(form, INTAKE_FIELDS.resume),
      coverLetter: fileOf(form, INTAKE_FIELDS.coverLetter),
      answers,
      assessments,
      resultFiles,
      ip: request.headers.get("cf-connecting-ip")?.trim() || null,
    });
    for (const documentId of answer.documentIds) runAfterResponse(() => extractDocumentText(documentId));
    return json(answer.body, answer.status);
  } catch (error) {
    console.error("intake.failed", errorFields(error));
    return fail(500, "save_failed", "We couldn't send your application. Try again in a few minutes.");
  }
}

/** A GET answers 404 like no route at all; other methods get Next.js's 405. */
export async function GET(): Promise<Response> {
  return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
}
