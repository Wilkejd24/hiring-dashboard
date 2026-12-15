import { APPLICANT_COOKIE } from "@/src/access/applicant";
import { submitQuestionnaire, type StepSubmitAnswer } from "@/src/access/steps";
import { errorFields } from "@/src/core/log";
import { isSameOrigin } from "@/src/http/same-origin";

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

/**
 * POST /my/steps/<stepId> (E04-REQ-29..31, INV-8): the applicant sends a
 * questionnaire, a JSON body `{answers: {q_<id>: text}}`. The application is
 * the one the `hd_applicant` cookie's link opens, never one named in the
 * request. Same-origin only (403); a declared length is required (411), 413
 * past 2 MiB. Answers as `submitQuestionnaire` does: 200, 400 with field
 * messages, 403 when the link no longer works, 409 when a rule refuses.
 * Nothing here logs an answer or the token (E04-REQ-40).
 */
export async function POST(request: Request, { params }: { params: Promise<{ stepId: string }> }): Promise<Response> {
  if (!isSameOrigin(request)) return fail(403, "forbidden", "Send your answers from your application page.");
  const lengthHeader = request.headers.get("content-length");
  if (lengthHeader === null || !/^\d+$/.test(lengthHeader.trim())) return fail(411, "length_required", "Send the form with its size.");
  if (Number(lengthHeader) > MAX_STEP_BYTES) return fail(413, "too_large", "Your answers are too long.");
  const { stepId } = await params;
  let body: unknown;
  try {
    const text = await request.text();
    if (new TextEncoder().encode(text).byteLength > MAX_STEP_BYTES) return fail(413, "too_large", "Your answers are too long.");
    body = JSON.parse(text);
  } catch {
    return fail(400, "invalid_input", "Check your answers and try again.");
  }
  const raw = (body as { answers?: unknown } | null)?.answers;
  const answers: Record<string, unknown> = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  try {
    const answer = await submitQuestionnaire(tokenOf(request), stepId, answers, { ip: request.headers.get("cf-connecting-ip")?.trim() || null });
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
