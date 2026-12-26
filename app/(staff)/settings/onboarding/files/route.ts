import { actorFromSession } from "@/data/access";
import { addCompanyFile, checkCompanyFileAccess } from "@/data/access/onboarding-company-files";
import { MAX_DOCUMENT_BYTES } from "@/data/core/document-types";
import { errorFields } from "@/data/core/log";
import { fail, type ActionResult } from "@/data/core/result";
import { isSameOrigin } from "@/data/http/same-origin";
import { staffSessionFrom } from "@/data/identity/session";

export const dynamic = "force-dynamic";

/** Room for the multipart envelope around one file. */
const ENVELOPE_BYTES = 64 * 1024;

const STATUS: Record<string, number> = {
  invalid_input: 400,
  unauthorized: 401,
  length_required: 411,
  forbidden: 403,
  too_large: 413,
  file_refused: 422,
  storage_failed: 503,
  save_failed: 500,
};

const json = <T,>(result: ActionResult<T>) =>
  Response.json(result, { status: result.ok ? 200 : (STATUS[result.error.code] ?? 400), headers: { "Cache-Control": "no-store" } });

/**
 * POST /settings/onboarding/files (Epic 8, story 8.3, E08-REQ-18): one
 * multipart file per request, the file a template task attaches (a handbook to
 * read and acknowledge). Same-origin only; needs a staff session; the data
 * access layer checks `onboarding.manage` before the body is read and records
 * a refusal. Answers with the JSON `ActionResult`.
 */
export async function POST(request: Request): Promise<Response> {
  if (!isSameOrigin(request)) return json(fail("forbidden", "Upload from Settings → Onboarding."));
  const session = await staffSessionFrom(request.headers);
  if (!session) return json(fail("unauthorized", "Your session ended. Sign in again."));
  const actor = actorFromSession(session);

  try {
    const refused = await checkCompanyFileAccess(actor);
    if (refused) return json(refused);
  } catch (error) {
    console.error("onboarding file upload failed", errorFields(error));
    return json(fail("save_failed", "Couldn't save. Check your connection and try again."));
  }

  // A body without a length (chunked) would be read whole before any check: refuse it.
  const lengthHeader = request.headers.get("content-length");
  if (lengthHeader === null || !/^\d+$/.test(lengthHeader.trim())) return json(fail("length_required", "Send the file with its size."));
  if (Number(lengthHeader) > MAX_DOCUMENT_BYTES + ENVELOPE_BYTES) {
    return json(fail("too_large", "Larger than the 25 MB limit.", { file: "Larger than the 25 MB limit." }, { reason: "too_large" }));
  }

  let file: File;
  try {
    const form = await request.formData();
    const files = form.getAll("file").filter((v): v is File => typeof v !== "string");
    if (files.length !== 1) return json(fail("invalid_input", "Send one file per request."));
    file = files[0];
  } catch {
    return json(fail("invalid_input", "Send one file per request."));
  }

  try {
    return json(await addCompanyFile(actor, { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) }));
  } catch (error) {
    console.error("onboarding file upload failed", errorFields(error));
    return json(fail("save_failed", "Couldn't save. Check your connection and try again."));
  }
}
