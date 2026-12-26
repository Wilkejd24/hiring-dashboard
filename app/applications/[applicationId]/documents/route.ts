import { actorFromSession } from "@/data/access";
import { checkUploadAccess, uploadDocument } from "@/data/access/documents";
import { extractDocumentText } from "@/data/access/text-extraction";
import { MAX_DOCUMENT_BYTES } from "@/data/core/document-types";
import { fail, type ActionResult } from "@/data/core/result";
import { runAfterResponse } from "@/data/http/after-response";
import { isSameOrigin } from "@/data/http/same-origin";
import { staffSessionFrom } from "@/data/identity/session";
import { errorFields } from "@/data/core/log";

export const dynamic = "force-dynamic";

/** Room for the multipart envelope around one file. */
const ENVELOPE_BYTES = 64 * 1024;

const STATUS: Record<string, number> = {
  invalid_input: 400,
  unauthorized: 401,
  length_required: 411,
  forbidden: 403,
  not_found: 404,
  too_large: 413,
  file_refused: 422,
  storage_failed: 503,
  save_failed: 500,
};

const json = <T,>(result: ActionResult<T>) =>
  Response.json(result, { status: result.ok ? 200 : (STATUS[result.error.code] ?? 400), headers: { "Cache-Control": "no-store" } });

/**
 * POST /applications/<id>/documents (AD-16): one multipart file per request,
 * so the browser can show each file's progress and one refused file never
 * blocks the others (E02-REQ-60). Same-origin only; needs a staff session;
 * the data access layer checks `document.manage` and records the attempt.
 * Answers with the JSON `ActionResult`. Once a document is saved, its text
 * extraction runs after the answer (story 2.5, AD-17) and never changes it.
 * A `replaces` field (a document id) puts the file in that document's place.
 */
export async function POST(request: Request, { params }: { params: Promise<{ applicationId: string }> }): Promise<Response> {
  if (!isSameOrigin(request)) return json(fail("forbidden", "Upload from the candidate's profile."));
  const session = await staffSessionFrom(request.headers);
  if (!session) return json(fail("unauthorized", "Your session ended. Sign in again."));
  const { applicationId } = await params;
  const actor = actorFromSession(session);

  // E02-REQ-43, F-R4: permission before the length, size and form, so a refused request is recorded unread.
  try {
    const refused = await checkUploadAccess(actor, applicationId);
    if (refused) return json(refused);
  } catch (error) {
    console.error("document upload failed", errorFields(error));
    return json(fail("save_failed", "Couldn't save. Check your connection and try again."));
  }

  // A body without a length (chunked) would be read whole before any check: refuse it.
  const lengthHeader = request.headers.get("content-length");
  if (lengthHeader === null || !/^\d+$/.test(lengthHeader.trim())) {
    return json(fail("length_required", "Send the file with its size."));
  }
  const length = Number(lengthHeader);
  if (length > MAX_DOCUMENT_BYTES + ENVELOPE_BYTES) {
    return json(fail("too_large", "Larger than the 25 MB limit.", { file: "Larger than the 25 MB limit." }, { reason: "too_large" }));
  }

  let file: File | null = null;
  let replaces: string | undefined;
  try {
    const form = await request.formData();
    const files = form.getAll("file").filter((v): v is File => typeof v !== "string");
    if (files.length !== 1) return json(fail("invalid_input", "Send one file per request."));
    file = files[0];
    const old = form.get("replaces");
    if (typeof old === "string") replaces = old;
  } catch {
    return json(fail("invalid_input", "Send one file per request."));
  }

  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const result = await uploadDocument(actor, applicationId, { name: file.name, bytes }, replaces);
    if (result.ok) {
      const { documentId } = result.data;
      runAfterResponse(() => extractDocumentText(documentId));
    }
    return json(result);
  } catch (error) {
    console.error("document upload failed", errorFields(error));
    return json(fail("save_failed", "Couldn't save. Check your connection and try again."));
  }
}
