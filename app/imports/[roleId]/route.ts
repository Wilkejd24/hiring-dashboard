import { actorFromSession } from "@/data/access";
import {
  checkImportAccess,
  IMPORT_FAILED_MESSAGE,
  IMPORT_MAY_HAVE_SAVED,
  importStepSchema,
  previewImport,
} from "@/data/access/import";
import { confirmImport } from "@/data/access/import-confirm";
import { MAX_CSV_BYTES } from "@/data/core/import-format";
import { MAX_ZIP_BYTES, ZIP_LIMIT_LABEL } from "@/data/core/import-zip-rules";
import { extractDocumentText } from "@/data/access/text-extraction";
import { fail, type ActionResult } from "@/data/core/result";
import { runAfterResponse } from "@/data/http/after-response";
import { isSameOrigin } from "@/data/http/same-origin";
import { staffSessionFrom } from "@/data/identity/session";
import { errorFields } from "@/data/core/log";

export const dynamic = "force-dynamic";

/** The ZIP limit plus room for the CSV, the choices and the multipart envelope. */
const MAX_BODY_BYTES = MAX_ZIP_BYTES + 2 * 1024 * 1024;

const STATUS: Record<string, number> = {
  invalid_input: 400,
  not_csv: 400,
  invalid_assignment: 400,
  choices_incomplete: 400,
  stages_changed: 409,
  unauthorized: 401,
  length_required: 411,
  forbidden: 403,
  not_found: 404,
  too_large: 413,
  zip_refused: 413,
  role_not_accepting: 409,
  save_failed: 500,
};

const json = <T,>(result: ActionResult<T>) =>
  Response.json(result, { status: result.ok ? 200 : (STATUS[result.error.code] ?? 400), headers: { "Cache-Control": "no-store" } });

const text = (v: FormDataEntryValue | null) => (typeof v === "string" ? v : undefined);
const files = (form: FormData, name: string) => form.getAll(name).filter((v): v is File => typeof v !== "string");

/**
 * POST /imports/<roleId> (E02-REQ-33..36, AD-22): multipart with `step`
 * (`preview` or `confirm`), one `csv` file and the JSON `choices`; preview
 * adds the ZIP's `entries` list read in the browser, confirm adds at most one
 * `zip` file and the JSON `assignments`. Same-origin only; needs a staff
 * session; the data access layer checks `candidate.import` and records the
 * attempt. Answers with the JSON `ActionResult`.
 *
 * The permission is checked before the length, size and form (E02-REQ-43,
 * F-R4), so an interviewer's request is refused and recorded unread; the URL
 * query `?step=preview` names the refusal's action (`candidate.import_previewed`),
 * anything else records `candidate.imported`. Once the save has been tried, an
 * unexpected failure answers "may have saved" (F-R1).
 */
export async function POST(request: Request, { params }: { params: Promise<{ roleId: string }> }): Promise<Response> {
  if (!isSameOrigin(request)) return json(fail("forbidden", "Import from the role's import page."));
  const session = await staffSessionFrom(request.headers);
  if (!session) return json(fail("unauthorized", "Your session ended. Sign in again."));
  const { roleId } = await params;
  const actor = actorFromSession(session);

  try {
    const urlStep = new URL(request.url).searchParams.get("step") === "preview" ? "preview" : "confirm";
    const refused = await checkImportAccess(actor, roleId, urlStep);
    if (refused) return json(refused);
  } catch (error) {
    console.error("import request failed", errorFields(error));
    return json(fail("save_failed", IMPORT_FAILED_MESSAGE));
  }

  // A body without a length (chunked) would be read whole before any check: refuse it.
  const lengthHeader = request.headers.get("content-length");
  if (lengthHeader === null || !/^\d+$/.test(lengthHeader.trim())) return json(fail("length_required", "Send the files with their size."));
  if (Number(lengthHeader) > MAX_BODY_BYTES) {
    return json(fail("too_large", `The ZIP file is larger than the ${ZIP_LIMIT_LABEL} limit. Download fewer files and try again.`));
  }

  let form: FormData | null;
  try {
    form = await request.formData();
  } catch {
    return json(fail("invalid_input", "Choose a CSV file."));
  }
  const step = importStepSchema.safeParse(form.get("step"));
  if (!step.success) return json(fail("invalid_input", "Choose a CSV file."));
  const csvFiles = files(form, "csv");
  let zipFiles: File[] | null = files(form, "zip");
  if (csvFiles.length !== 1) return json(fail("invalid_input", "Choose one CSV file."));
  if (zipFiles.length > 1) return json(fail("invalid_input", "Choose at most one ZIP file."));
  const [csvFile] = csvFiles;
  if (csvFile.size > MAX_CSV_BYTES) return json(fail("invalid_input", "The CSV file is too large."));
  const choices = text(form.get("choices"));
  const entries = text(form.get("entries"));
  const assignments = text(form.get("assignments"));

  let saveTried = false;
  try {
    const csv = { text: await csvFile.text(), name: csvFile.name };
    if (step.data === "preview") {
      form = null;
      return json(await previewImport(actor, roleId, { csv, choices, entries }));
    }
    const zip = zipFiles[0] ? new Uint8Array(await zipFiles[0].arrayBuffer()) : null;
    // Only one copy of the ZIP stays reachable while the files are stored (Worker memory, 128 MB).
    form = null;
    zipFiles = null;
    saveTried = true;
    const confirmed = await confirmImport(actor, roleId, { csv, choices, assignments, zip });
    if (confirmed.ok && confirmed.data.documentIds.length > 0) {
      // Story 2.5 (AD-17, AD-23): read each stored file's text after the answer, one at a time;
      // anything not finished stays pending for the 15-minute sweep.
      const ids = confirmed.data.documentIds;
      runAfterResponse(async () => {
        for (const id of ids) await extractDocumentText(id);
      });
    }
    return json(confirmed);
  } catch (error) {
    console.error("import request failed", errorFields(error));
    return json(fail("save_failed", saveTried ? IMPORT_MAY_HAVE_SAVED : IMPORT_FAILED_MESSAGE));
  }
}
