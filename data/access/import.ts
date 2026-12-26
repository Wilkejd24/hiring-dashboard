import { inArray } from "drizzle-orm";
import * as z from "zod";
import { zipLimitProblem } from "@/data/core/import-zip-rules";
import { MAX_CSV_BYTES, readImportCsv, type ImportFile } from "@/data/core/import-format";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { importChoicesSchema, zipEntriesSchema } from "@/data/hiring/import-choices";
import { importRoleTx } from "@/data/hiring/import";
import {
  previewImportTx,
  type ImportPreview,
  type PreviewFiles,
  type PreviewRow,
} from "@/data/hiring/import-preview";
import type { RoleStatus } from "@/data/hiring/model";
import { role } from "@/data/hiring/schema";
import { roleIdSchema } from "@/data/hiring/roles";
import type { Stage } from "@/data/hiring/setup-definition";
import { withAccess, type Actor, type Tx } from "./index";
import { hiddenEmails, roleScopeTx, type Viewer } from "./role-limit";
import { hiringResult, permissionFirst, ROLE_NOT_FOUND } from "./roles";
import { errorFields } from "@/data/core/log";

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
export const ZIP_UNREADABLE = "The ZIP file can't be read. Download the folder again and try again.";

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

export type CsvInput = { text: string; name: string };

const tooBig = (what: string) => `The ${what} is too large.`;

export function readCsv(csv: CsvInput | null): ActionResult<ImportFile> {
  if (!csv) return fail("invalid_input", "Choose a CSV file.");
  if (new TextEncoder().encode(csv.text).byteLength > MAX_CSV_BYTES) return fail("invalid_input", tooBig("CSV file"));
  const read = readImportCsv(csv.text, csv.name);
  if (!read.ok) return fail("not_csv", read.message);
  if (read.file.rows.length === 0) return fail("not_csv", "The CSV file has no rows to import.");
  return ok(read.file);
}

export function parseJson(text: unknown): unknown {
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
export function importResult<T>(error: unknown): ActionResult<T> {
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
