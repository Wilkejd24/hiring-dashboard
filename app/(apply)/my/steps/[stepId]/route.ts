import { APPLICANT_COOKIE } from "@/data/access/applicant";
import { submitAssessmentsStep, submitIntroVideo, submitQuestionnaire, type StepSubmitAnswer } from "@/data/access/step-submissions";
import { extractDocumentText } from "@/data/access/text-extraction";
import { ASSESSMENT_FIELD, assessmentFileField, assessmentKeys, MAX_ASSESSMENT_FIELDS, MAX_RESULT_FILES, TOO_MANY_ASSESSMENT_FIELDS, type AssessmentKey } from "@/data/hiring/assessments";
import { BODY_TOO_LARGE, MAX_INTAKE_BYTES } from "@/data/hiring/intake-form";
import { runAfterResponse } from "@/data/http/after-response";
import { errorFields } from "@/data/core/log";
import { isSameOrigin } from "@/data/http/same-origin";

export const dynamic = "force-dynamic";

/**
 * The largest body taken: 40 long answers of 10,000 characters, up to 4
 * bytes each in UTF-8, with room for the JSON around them.
 */
const MAX_STEP_BYTES = 2_097_152;

const json = (body: StepSubmitAnswer["body"], status: number) =>
  Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const fail = (status: number, code: string, message: string) => json({ ok: false, error: { code, message } }, status);

/** The `hd_applicant` cookie's value from the request, or null. */
function tokenOf(request: Request): string | null {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === APPLICANT_COOKIE) return rest.join("=") || null;
  }
  return null;
}

/** The `a_<key>_<field>` text fields and `a_<key>_file` files of a multipart assessments step; null past MAX_ASSESSMENT_FIELDS. */
function assessmentsOf(form: FormData) {
  const fields: Record<string, string> = {};
  for (const [key, value] of form.entries()) {
    if (typeof value === "string" && ASSESSMENT_FIELD.test(key) && !Object.hasOwn(fields, key)) {
      if (Object.keys(fields).length >= MAX_ASSESSMENT_FIELDS) return null;
      fields[key] = value;
    }
  }
  const files: Partial<Record<AssessmentKey, File>> = {};
  for (const key of assessmentKeys) {
    const value = form.get(assessmentFileField(key));
    if (value instanceof File) files[key] = value;
  }
  return { fields, files };
}

/**
 * POST /my/steps/<stepId> (E04-REQ-29..34, INV-8): the applicant sends a
 * step. A questionnaire posts JSON `{answers: {q_<id>: text}}`; an intro
 * video posts JSON `{kind: "intro_video", url, note}`; an assessments step
 * posts multipart (`a_<key>_<field>` fields, `a_<key>_file` files, at most
 * one file per assessment). The application is the one the `hd_applicant`
 * cookie's link opens, never one named in the request. Same-origin only
 * (403); a declared length is required (411); 413 past 2 MiB of JSON or
 * 30 MiB of multipart. Answers as the access layer does: 200, 400 with field
 * messages, 403 when the link no longer works, 409 when a rule refuses, 503
 * when files can't be stored. Saved result files' text is read after the
 * answer. Nothing here logs an answer, a link, a file name or the token
 * (E04-REQ-40).
 */
export async function POST(request: Request, { params }: { params: Promise<{ stepId: string }> }): Promise<Response> {
  if (!isSameOrigin(request)) return fail(403, "forbidden", "Send your answers from your application page.");
  const lengthHeader = request.headers.get("content-length");
  if (lengthHeader === null || !/^\d+$/.test(lengthHeader.trim())) return fail(411, "length_required", "Send the form with its size.");
  const multipart = (request.headers.get("content-type") ?? "").toLowerCase().startsWith("multipart/form-data");
  if (Number(lengthHeader) > (multipart ? MAX_INTAKE_BYTES : MAX_STEP_BYTES)) {
    return fail(413, "too_large", multipart ? BODY_TOO_LARGE : "Your answers are too long.");
  }
  const { stepId } = await params;
  const ip = request.headers.get("cf-connecting-ip")?.trim() || null;

  if (multipart) {
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return fail(400, "invalid_input", "Check the form and try again.");
    }
    if ([...form.values()].filter((v) => v instanceof File).length > MAX_RESULT_FILES) {
      return fail(400, "too_many_files", "Send at most one file per assessment.");
    }
    const posted = assessmentsOf(form);
    if (!posted) return fail(400, "too_many_fields", TOO_MANY_ASSESSMENT_FIELDS);
    try {
      const answer = await submitAssessmentsStep(tokenOf(request), stepId, posted, { ip });
      for (const documentId of answer.documentIds) runAfterResponse(() => extractDocumentText(documentId));
      return json(answer.body, answer.status);
    } catch (error) {
      console.error("candidate_step.submit_failed", errorFields(error));
      return fail(500, "failed", "We couldn't send this step. Try again in a few minutes.");
    }
  }

  let body: unknown;
  try {
    const text = await request.text();
    if (new TextEncoder().encode(text).byteLength > MAX_STEP_BYTES) return fail(413, "too_large", "Your answers are too long.");
    body = JSON.parse(text);
  } catch {
    return fail(400, "invalid_input", "Check your answers and try again.");
  }
  const posted = (body && typeof body === "object" && !Array.isArray(body) ? body : {}) as { kind?: unknown; answers?: unknown; url?: unknown; note?: unknown };
  try {
    if (posted.kind === "intro_video") {
      const answer = await submitIntroVideo(tokenOf(request), stepId, { url: posted.url, note: posted.note }, { ip });
      return json(answer.body, answer.status);
    }
    const raw = posted.answers;
    const answers: Record<string, unknown> = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
    const answer = await submitQuestionnaire(tokenOf(request), stepId, answers, { ip });
    return json(answer.body, answer.status);
  } catch (error) {
    console.error("candidate_step.submit_failed", errorFields(error));
    return fail(500, "failed", "We couldn't send your answers. Try again in a few minutes.");
  }
}

/** A GET answers 404 like no route at all. */
export async function GET(): Promise<Response> {
  return new Response("Not found", { status: 404, headers: { "Cache-Control": "private, no-store" } });
}
