import { APPLICANT_COOKIE } from "@/data/access/applicant";
import { acknowledgeTask, submitDetails, tickTask, uploadTaskFile, type HireTaskAnswer } from "@/data/access/new-hire-tasks";
import { extractDocumentText } from "@/data/access/text-extraction";
import { MAX_DOCUMENT_BYTES } from "@/data/core/document-types";
import { errorFields } from "@/data/core/log";
import { runAfterResponse } from "@/data/http/after-response";
import { isSameOrigin } from "@/data/http/same-origin";

export const dynamic = "force-dynamic";

const MAX_JSON_BYTES = 16_384;
/** One file plus the form around it. */
const MAX_UPLOAD_BYTES = MAX_DOCUMENT_BYTES + 65_536;

const json = (body: HireTaskAnswer["body"], status: number) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const fail = (status: number, code: string, message: string) => json({ ok: false, error: { code, message } }, status);

function tokenOf(request: Request): string | null {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === APPLICANT_COOKIE) return rest.join("=") || null;
  }
  return null;
}

/**
 * POST /my/welcome-tasks/<taskId>/submit (E08-REQ-40..45, INV-8): the new hire does one of their own tasks. JSON
 * `{action: "acknowledge", confirm: true}`, `{action: "tick"}` or `{action: "details", ...D12 fields}`; multipart with
 * one `file` for an Upload task. The application is the one the `hd_applicant` cookie's link opens, never one named
 * in the request. Same-origin only (403); a declared length is required (411); 413 past the limits. Answers: 200,
 * 400 with field messages, 403 when the link no longer works, 404 for a task that isn't theirs, 409 when a rule
 * refuses, 503 when the file can't be stored. Nothing here logs a detail, a file name or the token (INV-9).
 */
export async function POST(request: Request, { params }: { params: Promise<{ taskId: string }> }): Promise<Response> {
  if (!isSameOrigin(request)) return fail(403, "forbidden", "Send this from your welcome page.");
  const lengthHeader = request.headers.get("content-length");
  if (lengthHeader === null || !/^\d+$/.test(lengthHeader.trim())) return fail(411, "length_required", "Send the form with its size.");
  const multipart = (request.headers.get("content-type") ?? "").toLowerCase().startsWith("multipart/form-data");
  if (Number(lengthHeader) > (multipart ? MAX_UPLOAD_BYTES : MAX_JSON_BYTES)) return fail(413, "too_large", multipart ? "That file is too large." : "That is too long.");
  const { taskId } = await params;
  const context = { ip: request.headers.get("cf-connecting-ip")?.trim() || null };
  const token = tokenOf(request);

  try {
    if (multipart) {
      let file: FormDataEntryValue | null;
      try {
        file = (await request.formData()).get("file");
      } catch {
        return fail(400, "invalid_input", "Check the file and try again.");
      }
      if (!(file instanceof File)) return json({ ok: false, error: { code: "invalid_input", message: "Check the highlighted fields.", fields: { file: "Choose a file." } } }, 400);
      const answer = await uploadTaskFile(token, taskId, { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) }, context);
      if (answer.documentId) {
        const documentId = answer.documentId;
        runAfterResponse(() => extractDocumentText(documentId));
      }
      return json(answer.body, answer.status);
    }
    let body: unknown;
    try {
      body = JSON.parse(await request.text());
    } catch {
      return fail(400, "invalid_input", "Check what you entered and try again.");
    }
    const posted = (body && typeof body === "object" && !Array.isArray(body) ? body : {}) as Record<string, unknown>;
    const answer =
      posted.action === "acknowledge"
        ? await acknowledgeTask(token, taskId, posted.confirm, context)
        : posted.action === "tick"
          ? await tickTask(token, taskId, context)
          : posted.action === "details"
            ? await submitDetails(token, taskId, posted, context)
            : null;
    if (!answer) return fail(400, "invalid_input", "Check what you entered and try again.");
    return json(answer.body, answer.status);
  } catch (error) {
    console.error("new_hire_task.submit_failed", errorFields(error));
    return fail(500, "failed", "We couldn't save this. Try again in a few minutes.");
  }
}

/** A GET answers 404 like no route at all (the screen is the page above it). */
export async function GET(): Promise<Response> {
  return new Response("Not found", { status: 404, headers: { "Cache-Control": "private, no-store" } });
}
