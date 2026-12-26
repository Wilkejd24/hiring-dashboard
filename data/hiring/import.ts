import { eq } from "drizzle-orm";
import { importedOutcomeReason, parseImportDate } from "@/data/core/import-values";
import { type ZipEntry } from "@/data/core/import-zip-rules";
import { type ImportFile } from "@/data/core/import-format";
import type { Tx } from "@/data/platform/db";
import { addCandidateTx } from "./candidate-add";
import { candidateSchema } from "./candidates";
import { HiringInputError } from "./errors";
import { currentVersionTx, roleIdSchema } from "./roles";
import * as schema from "./schema";
import { type ImportPreview, previewImportTx } from "./import-preview";
import type { ImportChoices, Assignments } from "./import-choices";

/**
 * Import of hires already under way (E02-REQ-33..36, 57, 58, 62..69, AD-21,
 * AD-22). `previewImportTx` only reads; `importCandidatesTx` re-runs the same
 * preview inside its transaction (role locked) and creates the applications
 * through `addCandidateTx`. Neither checks a permission: callers reach them
 * through `data/access/import.ts`. Files are stored afterwards by the access
 * layer through story 2.2's upload path.
 */

export type FileToStore = { name: string; path: string; rowIndex: number; applicationId: string; assigned: boolean };

export type ImportResult = {
  preview: ImportPreview;
  /** Created application id per row index (AD-22: hand assignments resolve by row index). */
  created: { rowIndex: number; applicationId: string; personId: string; samePerson: boolean }[];
  /** Matched files, then hand-assigned ones, each with its new application. */
  filesToStore: FileToStore[];
  /** Unmatched files the hiring manager left out: not stored. */
  leftOut: number;
};

/**
 * E02-REQ-36, 58, 62, 65, AD-21, AD-22: re-runs the preview with the role
 * locked, refuses assignments that name a file the preview does not list as
 * unmatched or a row it does not create (nothing written), then creates each
 * row through `addCandidateTx` (origin `imported`). Null when the role is unknown.
 */
export async function importCandidatesTx(
  tx: Tx,
  roleId: string,
  input: {
    file: ImportFile;
    choices: ImportChoices;
    entries: readonly ZipEntry[];
    assignments: Assignments;
    actorUserId: string;
    blockedEmails?: ReadonlySet<string>;
  },
): Promise<ImportResult | null> {
  const preview = await previewImportTx(tx, roleId, input.file, input.choices, input.entries, { lock: true, blockedEmails: input.blockedEmails });
  if (!preview) return null;

  const creating = new Set(preview.rows.filter((r) => r.status !== "skipped").map((r) => r.index));
  const unmatched = new Map(preview.files.unmatched.map((f) => [f.name, f]));
  for (const [fileName, rowIndex] of Object.entries(input.assignments)) {
    if (!unmatched.has(fileName) || !creating.has(rowIndex)) {
      throw new HiringInputError(
        "invalid_assignment",
        "The file choices no longer match this import. Go back, check the files and try again.",
      );
    }
  }

  const now = new Date();
  const created: ImportResult["created"] = [];
  const byRow = new Map<number, string>();
  for (const row of preview.rows) {
    if (row.status === "skipped") continue;
    const source = input.file.rows[row.index];
    const decidedAt = row.decisionDate ? (parseImportDate(row.decisionDate) as Date) : now;
    const added = await addCandidateTx(
      tx,
      roleId,
      candidateSchema.parse({ name: source.name, email: source.email, phone: source.phone, source: source.source }),
      {
        origin: "imported",
        actorUserId: input.actorUserId,
        allowSamePerson: true,
        imported: {
          stageId: row.stage!.id,
          rating: row.rating,
          outcome: row.outcome ? { value: row.outcome, reason: importedOutcomeReason(row.outcomeText), decidedAt } : null,
        },
      },
    );
    if (!added) return null;
    created.push({ rowIndex: row.index, applicationId: added.applicationId, personId: added.personId, samePerson: added.samePerson });
    byRow.set(row.index, added.applicationId);
  }

  const assigned = new Map(Object.entries(input.assignments));
  const filesToStore: FileToStore[] = [];
  for (const f of preview.files.matched) {
    filesToStore.push({ name: f.name, path: f.path, rowIndex: f.rowIndex, applicationId: byRow.get(f.rowIndex)!, assigned: false });
  }
  for (const f of preview.files.unmatched) {
    const rowIndex = assigned.get(f.name);
    if (rowIndex === undefined) continue;
    filesToStore.push({ name: f.name, path: f.path, rowIndex, applicationId: byRow.get(rowIndex)!, assigned: true });
  }
  return { preview, created, filesToStore, leftOut: preview.files.unmatched.length - assigned.size };
}

/** Whether a role takes imports, for the page (no lock). Null when unknown. */
export async function importRoleTx(tx: Tx, roleId: string) {
  if (!roleIdSchema.safeParse(roleId).success) return null;
  const [role] = await tx
    .select({ id: schema.role.id, title: schema.role.title, status: schema.role.status })
    .from(schema.role)
    .where(eq(schema.role.id, roleId));
  if (!role) return null;
  const version = await currentVersionTx(tx, roleId);
  return { ...role, stages: version.definition.stages };
}
