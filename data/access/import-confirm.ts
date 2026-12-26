// Saves an import and then stores its files.

import { MAX_DOCUMENT_BYTES } from "@/data/core/document-types";
import { htmlToText } from "@/data/core/html-text";
import {
  indeedTextName,
  isHtmlName,
  zipLimitProblem,
  type ZipEntry,
} from "@/data/core/import-zip-rules";
import { listZip, readZipEntry, ZipReadError } from "@/data/core/import-zip";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { assignmentsSchema, importChoicesSchema } from "@/data/hiring/import-choices";
import { importCandidatesTx, type ImportResult } from "@/data/hiring/import";
import { roleIdSchema } from "@/data/hiring/roles";
import { withAccess, type Actor } from "./index";
import { hiddenEmails } from "./role-limit";
import { uploadDocument } from "./documents";
import { permissionFirst, ROLE_NOT_FOUND } from "./roles";
import { errorFields } from "@/data/core/log";
import { type CsvInput, readCsv, parseJson, ZIP_UNREADABLE, importResult } from "./import";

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
