import { inArray } from "drizzle-orm";
import * as z from "zod";
import { MAX_DOCUMENT_BYTES } from "@/src/core/document-types";
import { htmlToText } from "@/src/core/html-text";
import {
  indeedTextName,
  isHtmlName,
  zipLimitProblem,
  type ZipEntry,
} from "@/src/core/import-zip-rules";
import { MAX_CSV_BYTES, readImportCsv, type ImportFile } from "@/src/core/import-format";
import { listZip, readZipEntry, ZipReadError } from "@/src/core/import-zip";
import { fail, ok, type ActionResult } from "@/src/core/result";
import { assignmentsSchema, importChoicesSchema, zipEntriesSchema } from "@/src/hiring/import-choices";
import {
  importCandidatesTx,
  importRoleTx,
  type ImportResult,
} from "@/src/hiring/import";
import {
  previewImportTx,
  type ImportPreview,
  type PreviewFiles,
  type PreviewRow,
} from "@/src/hiring/import-preview";
import type { RoleStatus } from "@/src/hiring/model";
import { role } from "@/src/hiring/schema";
import { roleIdSchema } from "@/src/hiring/roles";
import type { Stage } from "@/src/hiring/setup-definition";
import { withAccess, type Actor, type Tx } from "./index";
import { hiddenEmails, roleScopeTx, type Viewer } from "./role-limit";
import { uploadDocument } from "./documents";
import { hiringResult, permissionFirst, ROLE_NOT_FOUND } from "./roles";
import { errorFields } from "@/src/core/log";

/**
 * Import of hires already under way through the data access layer
 * (E02-REQ-33..36, 57, 58, 62..69, AD-4, AD-21..23). Everything needs
 * `candidate.import` (hiring manager, admin); interviewer attempts are refused
 * and recorded. Audit details hold only ids, enum values and counts (AD-15):
 * never names, emails, file names or the file's values.
 */

export type { ImportPreview, PreviewFiles, PreviewRow };

/** E02-UX-80 and the state patterns: a failed save keeps step 3. */
export const IMPORT_FAILED_MESSAGE = "Nothing was imported. Try again.";
/**
 * F-R1: once the save may have committed, an unexpected failure (or a lost
 * answer) never claims nothing was imported: a second Confirm would duplicate
 * rows without email.
 */
export const IMPORT_MAY_HAVE_SAVED = "The import may have saved. Check the role's candidate list before trying again.";
const ZIP_UNREADABLE = "The ZIP file can't be read. Download the folder again and try again.";

export type ImportPage = { id: string; title: string; status: RoleStatus; stages: Stage[] };

/**
 * The import page (E02-UX-79..88): the role and its current stages, or null
 * when unknown. Needs `candidate.import`, so an interviewer's visit is refused
 * and recorded (AccessRefusedError). Event `role.viewed`.
 */
export async function openImport(actor: Actor | null, roleId: string): Promise<ImportPage | null> {
  return withAccess<ImportPage | null>(
    actor,
    {
      permission: "candidate.import",
      action: "role.viewed",
      record: { type: "role", id: roleId },
      details: (r) => ({ status: r.status, stageCount: r.stages.length }),
    },
    (tx) => importRoleTx(tx, roleId),
  );
}

type CsvInput = { text: string; name: string };

const tooBig = (what: string) => `The ${what} is too large.`;

function readCsv(csv: CsvInput | null): ActionResult<ImportFile> {
  if (!csv) return fail("invalid_input", "Choose a CSV file.");
  if (new TextEncoder().encode(csv.text).byteLength > MAX_CSV_BYTES) return fail("invalid_input", tooBig("CSV file"));
  const read = readImportCsv(csv.text, csv.name);
  if (!read.ok) return fail("not_csv", read.message);
  if (read.file.rows.length === 0) return fail("not_csv", "The CSV file has no rows to import.");
  return ok(read.file);
}

function parseJson(text: unknown): unknown {
  if (text === undefined || text === null || text === "") return undefined;
  if (typeof text !== "string") return text;
  try {
    return JSON.parse(text);
  } catch {
    return Symbol("invalid");
  }
}

function previewCounts(p: ImportPreview) {
  return {
    rowCount: p.rows.length,
    createCount: p.counts.create,
    linkedCount: p.counts.linked,
    skippedCount: p.counts.skipped,
    filesMatched: p.files.matched.length,
    filesUnmatched: p.files.unmatched.length,
    filesSkipped: p.files.skipped.length,
  };
}

/** Unknown failures (a database error) become the step 3 message; refusals keep their own. */
function importResult<T>(error: unknown): ActionResult<T> {
  try {
    return hiringResult<T>(error);
  } catch {
    console.error("import failed", errorFields(error));
    return fail("save_failed", IMPORT_FAILED_MESSAGE);
  }
}

/** Epic 16 story 2: a linked person's roles that are hidden from the importer are not listed. */
async function maskHiddenTx(tx: Tx, viewer: Viewer, preview: ImportPreview): Promise<ImportPreview> {
  const scope = await roleScopeTx(tx, viewer);
  if (scope.hiddenRoleIds.size === 0) return preview;
  const hiddenTitles = new Set((await tx.select({ title: role.title }).from(role).where(inArray(role.id, [...scope.hiddenRoleIds]))).map((r) => r.title));
  const rows = preview.rows.map((row) =>
    row.linkedPerson ? { ...row, linkedPerson: { ...row.linkedPerson, otherRoles: row.linkedPerson.otherRoles.filter((t) => !hiddenTitles.has(t)) } } : row,
  );
  return { ...preview, rows };
}

/**
 * E02-REQ-34, 35, 57, 58, 62..66, 69: what the import would create, link and
 * skip, and where each ZIP file would go, without writing anything. `entries`
 * is the ZIP's file list read in the browser (names and sizes; the ZIP itself
 * is sent only at confirm). Event `candidate.import_previewed` with counts.
 */
export async function previewImport(
  actor: Actor | null,
  roleId: string,
  input: { csv: CsvInput | null; choices?: unknown; entries?: unknown },
): Promise<ActionResult<ImportPreview>> {
  const refused = await permissionFirst<ImportPreview>(actor, "candidate.import", "candidate.import_previewed", { type: "role", id: roleId });
  if (refused) return refused;
  if (!roleIdSchema.safeParse(roleId).success) return fail("not_found", ROLE_NOT_FOUND);
  const file = readCsv(input.csv);
  if (!file.ok) return file;
  const choices = importChoicesSchema.safeParse(parseJson(input.choices) ?? {});
  if (!choices.success) return fail("invalid_input", "Choose a stage for each name in the file.");
  const entries = zipEntriesSchema.safeParse(parseJson(input.entries) ?? []);
  if (!entries.success) return fail("invalid_input", ZIP_UNREADABLE);
  const limit = zipLimitProblem(0, entries.data);
  if (limit) return fail("zip_refused", limit);
  try {
    const preview = await withAccess<ImportPreview | null>(
      actor,
      { permission: "candidate.import", action: "candidate.import_previewed", record: { type: "role", id: roleId }, details: previewCounts },
      async (tx, a) => {
        const blockedEmails = await hiddenEmails(tx, a, file.data.rows.map((r) => r.email));
        const found = await previewImportTx(tx, roleId, file.data, choices.data, entries.data, { blockedEmails });
        return found && maskHiddenTx(tx, a, found);
      },
    );
    return preview ? ok(preview) : fail("not_found", ROLE_NOT_FOUND);
  } catch (error) {
    return importResult(error);
  }
}

export type ImportOutcome = {
  roleId: string;
  roleTitle: string;
  /** Applications created (Will create plus Linked). */
  imported: number;
  /** Rows skipped with a cause. */
  skippedRows: number;
  files: {
    attached: number;
    /** Files not attached, with the cause: refused at preview, or at storing (type, content, empty text, storage). */
    skipped: { name: string; cause: string }[];
    leftOut: number;
  };
  /** Story 2.5: the stored documents, so the route can start their text extraction after it answers (ids only). */
  documentIds: string[];
};

/** Why a file failed at storing (E02-REQ-66, AD-22): S2's own message, or storage. */
function storeCause(result: ActionResult<unknown>): string {
  if (result.ok) return "";
  if (result.error.code === "storage_failed") return "couldn't be stored";
  return result.error.message;
}

type FileToStore = ImportResult["filesToStore"][number];

/** One matched or assigned file after the commit: read, HTML to text, then story 2.2's upload path. */
async function storeImportedFile(
  actor: Actor | null,
  f: FileToStore,
  zip: Uint8Array | null,
): Promise<{ ok: true; documentId: string } | { ok: false; cause: string }> {
  let bytes: Uint8Array | null = null;
  try {
    bytes = zip ? readZipEntry(zip, f.path) : null;
  } catch {
    bytes = null;
  }
  if (!bytes) return { ok: false, cause: "couldn't be read from the ZIP" };
  let upload: { name: string; bytes: Uint8Array } = { name: f.name, bytes };
  if (isHtmlName(f.name)) {
    if (bytes.byteLength > MAX_DOCUMENT_BYTES) return { ok: false, cause: "Larger than the 25 MB limit." };
    const text = htmlToText(bytes);
    if (!text) return { ok: false, cause: "no visible text" };
    upload = { name: indeedTextName(f.name), bytes: new TextEncoder().encode(`${text}\n`) };
  }
  bytes = null;
  let stored: ActionResult<{ documentId: string }>;
  try {
    stored = await uploadDocument(actor, f.applicationId, upload);
  } catch (error) {
    console.error("import.file_failed", errorFields(error));
    stored = fail("storage_failed", "couldn't be stored");
  }
  return stored.ok ? { ok: true, documentId: stored.data.documentId } : { ok: false, cause: storeCause(stored) };
}

/**
 * E02-REQ-36, 58, 62..67, AD-21..23: creates the applications in one
 * transaction (event `candidate.imported` with the created application ids
 * and counts), then stores each matched or hand-assigned file through story
 * 2.2's upload path, one at a time (each writes `document.uploaded`). HTML
 * pages are stored as their visible text. A file that fails is listed as
 * skipped; the applications and other files stay. The server lists the ZIP
 * itself and re-checks the CSV, the choices and the assignments.
 */
export async function confirmImport(
  actor: Actor | null,
  roleId: string,
  input: { csv: CsvInput | null; choices?: unknown; assignments?: unknown; zip: Uint8Array | null },
): Promise<ActionResult<ImportOutcome>> {
  const refused = await permissionFirst<ImportOutcome>(actor, "candidate.import", "candidate.imported", { type: "role", id: roleId });
  if (refused) return refused;
  if (!roleIdSchema.safeParse(roleId).success) return fail("not_found", ROLE_NOT_FOUND);
  const file = readCsv(input.csv);
  if (!file.ok) return file;
  const choices = importChoicesSchema.safeParse(parseJson(input.choices) ?? {});
  if (!choices.success) return fail("invalid_input", "Choose a stage for each name in the file.");
  const assignments = assignmentsSchema.safeParse(parseJson(input.assignments) ?? {});
  if (!assignments.success) return fail("invalid_assignment", "The file choices no longer match this import. Go back, check the files and try again.");

  let entries: ZipEntry[] = [];
  if (input.zip) {
    const bySize = zipLimitProblem(input.zip.byteLength, null);
    if (bySize) return fail("zip_refused", bySize);
    try {
      entries = listZip(input.zip);
    } catch (error) {
      if (error instanceof ZipReadError) return fail("zip_refused", ZIP_UNREADABLE);
      throw error;
    }
    const byCount = zipLimitProblem(input.zip.byteLength, entries);
    if (byCount) return fail("zip_refused", byCount);
  } else if (Object.keys(assignments.data).length > 0) {
    return fail("invalid_assignment", "The file choices no longer match this import. Go back, check the files and try again.");
  }

  let result: ImportResult | null;
  try {
    result = await withAccess<ImportResult | null>(
      actor,
      {
        permission: "candidate.import",
        action: "candidate.imported",
        record: { type: "role", id: roleId },
        details: (r) => ({
          createdApplicationIds: r.created.map((c) => c.applicationId),
          rowCount: r.preview.rows.length,
          createdCount: r.created.length,
          linkedCount: r.preview.counts.linked,
          skippedCount: r.preview.counts.skipped,
          filesMatched: r.preview.files.matched.length,
          filesAssigned: r.filesToStore.filter((f) => f.assigned).length,
          filesLeftOut: r.leftOut,
          filesSkipped: r.preview.files.skipped.length,
        }),
      },
      async (tx, user) =>
        importCandidatesTx(tx, roleId, {
          file: file.data,
          choices: choices.data,
          entries,
          assignments: assignments.data,
          actorUserId: user.userId,
          blockedEmails: await hiddenEmails(tx, user, file.data.rows.map((r) => r.email)),
        }),
    );
  } catch (error) {
    return importResult(error);
  }
  if (!result) return fail("not_found", ROLE_NOT_FOUND);

  // After the commit: each file alone, through the upload path (AD-22).
  const skipped = [...result.preview.files.skipped];
  let attached = 0;
  const documentIds: string[] = [];
  for (const f of result.filesToStore) {
    // F-R1: anything that throws for one file (ZIP read, HTML to text, storing)
    // skips that file only; the saved import still answers with its counts.
    try {
      const stored = await storeImportedFile(actor, f, input.zip);
      if (stored.ok) {
        attached += 1;
        documentIds.push(stored.documentId);
      } else skipped.push({ name: f.name, cause: stored.cause });
    } catch (error) {
      console.error("import.file_failed", errorFields(error));
      skipped.push({ name: f.name, cause: "couldn't be stored" });
    }
  }

  return ok({
    roleId: result.preview.role.id,
    roleTitle: result.preview.role.title,
    imported: result.created.length,
    skippedRows: result.preview.counts.skipped,
    files: { attached, skipped, leftOut: result.leftOut },
    documentIds,
  });
}

/** The two requests the import route takes. */
export const importStepSchema = z.enum(["preview", "confirm"]);
export type ImportStep = z.infer<typeof importStepSchema>;

/**
 * E02-REQ-43, F-R4: the route's permission check, before it reads the body,
 * so a refused request is recorded whatever its size or form. The same call
 * the steps make (allowed records nothing). The action follows the step.
 */
export async function checkImportAccess(actor: Actor | null, roleId: string, step: ImportStep): Promise<ActionResult<never> | null> {
  const action = step === "preview" ? "candidate.import_previewed" : "candidate.imported";
  return permissionFirst<never>(actor, "candidate.import", action, { type: "role", id: roleId });
}
