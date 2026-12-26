import { eq, inArray, sql } from "drizzle-orm";
import * as z from "zod";
import { person } from "@/src/core/schema";
import {
  choiceKey,
  importedOutcomeReason,
  namesOutcomes,
  namesStages,
  outcomeChoices,
  parseImportDate,
  ratingForSort,
  SKIP_STAGE,
  type ImportRating,
  type OutcomeChoice,
} from "@/src/core/import-values";
import { matchFile, nameForms } from "@/src/core/import-file-matching";
import { zipFileProblem, zipFiles, type ZipEntry } from "@/src/core/import-zip-rules";
import { type ImportFile } from "@/src/core/import-format";
import type { Tx } from "@/src/platform/db";
import { addCandidateTx, candidateSchema } from "./candidates";
import { HiringInputError } from "./errors";
import { acceptsImport, type ApplicationOutcome, type RoleStatus } from "./model";
import { currentVersionTx, roleIdSchema } from "./roles";
import * as schema from "./schema";

/**
 * Import of hires already under way (E02-REQ-33..36, 57, 58, 62..69, AD-21,
 * AD-22). `previewImportTx` only reads; `importCandidatesTx` re-runs the same
 * preview inside its transaction (role locked) and creates the applications
 * through `addCandidateTx`. Neither checks a permission: callers reach them
 * through `src/access/import.ts`. Files are stored afterwards by the access
 * layer through story 2.2's upload path.
 */

/** The hiring manager's step 2 choices: file stage key → stage id or "skip"; file outcome key → outcome. */
export const importChoicesSchema = z.object({
  stages: z.record(z.string().max(200), z.string().max(64)).default({}),
  outcomes: z.record(z.string().max(200), z.enum(outcomeChoices)).default({}),
});
export type ImportChoices = z.infer<typeof importChoicesSchema>;

/** The ZIP listing the browser read (preview), or the server read itself (confirm). */
export const zipEntriesSchema = z
  .array(z.object({ path: z.string().min(1).max(1024), size: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER) }))
  .max(5000);

/** Hand assignments: an unmatched file's name → the row index it attaches to (AD-22). */
export const assignmentsSchema = z.record(z.string().min(1).max(1024), z.number().int().min(0));
export type Assignments = z.infer<typeof assignmentsSchema>;

export type PreviewRowStatus = "create" | "linked" | "skipped";

export type PreviewRow = {
  /** Index into the file's rows (0-based); what assignments name. */
  index: number;
  /** The row number in the file (the header is row 1). */
  line: number;
  name: string;
  email: string | null;
  status: PreviewRowStatus;
  /** Why the row is skipped (E02-UX-85); null otherwise. */
  cause: string | null;
  stage: { id: string; name: string } | null;
  outcome: ApplicationOutcome | null;
  /** The file's outcome text, kept in the outcome reason (`Imported: “…”`). */
  outcomeText: string;
  rating: ImportRating | null;
  /** The row's decision date, `YYYY-MM-DD`; null when blank (an outcome then takes the import time). */
  decisionDate: string | null;
  /** E02-UX-86: the existing person a linked row joins, and their other roles. */
  linkedPerson: { id: string; name: string; otherRoles: string[] } | null;
};

export type PreviewFiles = {
  /** Files that matched exactly one row this import creates (E02-REQ-63). */
  matched: { name: string; path: string; size: number; rowIndex: number }[];
  /** Files that matched no row or several: assign by hand or leave out (E02-REQ-64, 69). */
  unmatched: { name: string; path: string; size: number; rowIndexes: number[] }[];
  /** Files refused by type or size, with the cause (E02-REQ-66). */
  skipped: { name: string; cause: string }[];
};

export type ImportPreview = {
  role: { id: string; title: string; status: RoleStatus };
  rows: PreviewRow[];
  files: PreviewFiles;
  counts: { create: number; linked: number; skipped: number };
};

const quoteLabel = (text: string) => `“${text.trim()}”`;

const CAUSE = {
  noName: "no name",
  stage: (s: string) => (s.trim() ? `stage ${quoteLabel(s)} not matched` : "no stage, not matched"),
  closed: "no outcome; this role is closed",
  date: (d: string) => `decision date ${quoteLabel(d)} can't be read`,
  sort: (s: string) => `screening sort ${quoteLabel(s)} not known`,
  duplicate: "already in this role",
  // Epic 16 story 2: the person applied only to roles the importer can't see.
  adminOnly: "only an admin can add this email address",
  // Story 6.11: like a hand add, an import never joins an archived person.
  archived: "matches an archived candidate. Unarchive them first",
};

const FIELD_CAUSE: Record<string, (row: ImportFile["rows"][number]) => string> = {
  name: () => "name is longer than 120 characters",
  email: (row) => `email address ${quoteLabel(row.email)} isn't valid`,
  phone: (row) => `phone ${quoteLabel(row.phone)} isn't a 10-digit US number`,
  source: () => "source is longer than 80 characters",
};

const isoDay = (date: Date) => date.toISOString().slice(0, 10);

/**
 * Checks the choices cover every stage and outcome in the file: a stage
 * maps to a current stage id or "skip"; a non-blank outcome to an outcome
 * or "none". Refuses the whole request otherwise (E02-UX-82: Next stays off).
 */
function resolveChoices(file: ImportFile, choices: ImportChoices, stageIds: Set<string>) {
  const hasStage = namesStages(file);
  const hasOutcome = namesOutcomes(file);
  const stageFor = new Map<string, string>();
  const outcomeFor = new Map<string, OutcomeChoice>();
  for (const row of file.rows) {
    if (hasStage) {
      const key = choiceKey(row.stage);
      if (!stageFor.has(key)) {
        const chosen = Object.hasOwn(choices.stages, key) ? choices.stages[key] : undefined;
        if (!chosen) {
          throw new HiringInputError("choices_incomplete", `Choose a stage for ${row.stage.trim() ? quoteLabel(row.stage) : "rows with no stage"}.`);
        }
        if (chosen !== SKIP_STAGE && !stageIds.has(chosen)) {
          throw new HiringInputError("stages_changed", "The role's stages changed. Go back and match the stages again.");
        }
        stageFor.set(key, chosen);
      }
    }
    if (hasOutcome) {
      const key = choiceKey(row.outcome);
      if (key && !outcomeFor.has(key)) {
        const chosen = Object.hasOwn(choices.outcomes, key) ? choices.outcomes[key] : undefined;
        if (!chosen) throw new HiringInputError("choices_incomplete", `Choose an outcome for ${quoteLabel(row.outcome)}.`);
        outcomeFor.set(key, chosen);
      }
    }
  }
  return { hasStage, stageFor, outcomeFor };
}

/**
 * AD-22: the ZIP's files against the rows this import creates. A file whose
 * name repeats another's is skipped (assignments name files by name).
 */
export function planFiles(entries: readonly ZipEntry[], rows: readonly PreviewRow[]): PreviewFiles {
  const candidates = rows.filter((r) => r.status !== "skipped").map((r) => ({ rowIndex: r.index, forms: nameForms(r.name) }));
  const files: PreviewFiles = { matched: [], unmatched: [], skipped: [] };
  const seen = new Set<string>();
  for (const f of zipFiles(entries)) {
    if (seen.has(f.name)) {
      files.skipped.push({ name: f.name, cause: "Another file in the ZIP has the same name." });
      continue;
    }
    seen.add(f.name);
    const problem = zipFileProblem(f.name, f.size);
    if (problem) {
      files.skipped.push({ name: f.name, cause: problem });
      continue;
    }
    const hits = matchFile(f.name, candidates);
    if (hits.length === 1) files.matched.push({ name: f.name, path: f.path, size: f.size, rowIndex: hits[0] });
    else files.unmatched.push({ name: f.name, path: f.path, size: f.size, rowIndexes: hits });
  }
  return files;
}

/**
 * E02-REQ-34, 35, 57, 58, 62, 65, 66: what the import would do, without
 * writing. Null when the role is unknown; refuses a Draft role.
 */
export async function previewImportTx(
  tx: Tx,
  roleId: string,
  file: ImportFile,
  choices: ImportChoices,
  entries: readonly ZipEntry[],
  opts: { lock?: boolean; blockedEmails?: ReadonlySet<string> } = {},
): Promise<ImportPreview | null> {
  if (!roleIdSchema.safeParse(roleId).success) return null;
  const query = tx
    .select({ id: schema.role.id, title: schema.role.title, status: schema.role.status })
    .from(schema.role)
    .where(eq(schema.role.id, roleId));
  const [role] = opts.lock ? await query.for("update") : await query;
  if (!role) return null;
  if (!acceptsImport(role.status)) throw new HiringInputError("role_not_accepting", "Open the role to import candidates.");
  const ended = role.status === "filled" || role.status === "closed";

  const version = await currentVersionTx(tx, roleId);
  const stages = version.definition.stages;
  const { hasStage, stageFor, outcomeFor } = resolveChoices(file, choices, new Set(stages.map((s) => s.id)));

  // Everyone the file's email addresses belong to, with their applications.
  const emails = [...new Set(file.rows.map((r) => r.email.trim().toLowerCase()).filter(Boolean))];
  const people = new Map<string, { id: string; name: string; inRole: boolean; archived: boolean; otherRoles: string[] }>();
  if (emails.length) {
    const found = await tx
      .select({ id: person.id, name: person.name, email: person.email, archivedAt: person.archivedAt })
      .from(person)
      .where(inArray(sql`lower(${person.email})`, emails));
    const apps = found.length
      ? await tx
          .select({ personId: schema.application.personId, roleId: schema.role.id, title: schema.role.title })
          .from(schema.application)
          .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId))
          .where(inArray(schema.application.personId, found.map((p) => p.id)))
          .orderBy(sql`${schema.application.createdAt} desc`)
      : [];
    for (const p of found) {
      const own = apps.filter((a) => a.personId === p.id);
      people.set(p.email!.toLowerCase(), {
        id: p.id,
        name: p.name,
        inRole: own.some((a) => a.roleId === roleId),
        archived: p.archivedAt !== null,
        otherRoles: own.filter((a) => a.roleId !== roleId).map((a) => a.title),
      });
    }
  }

  const claimed = new Set<string>();
  const rows: PreviewRow[] = file.rows.map((row, index) => {
    const base: PreviewRow = {
      index,
      line: row.line,
      name: row.name,
      email: row.email.trim().toLowerCase() || null,
      status: "skipped",
      cause: null,
      stage: null,
      outcome: null,
      outcomeText: row.outcome.trim(),
      rating: null,
      decisionDate: null,
      linkedPerson: null,
    };
    const skip = (cause: string): PreviewRow => ({ ...base, cause });
    if (!row.name.trim()) return skip(CAUSE.noName);

    const stageChoice = hasStage ? stageFor.get(choiceKey(row.stage))! : stages[0].id;
    if (stageChoice === SKIP_STAGE) return skip(CAUSE.stage(row.stage));
    const stage = stages.find((s) => s.id === stageChoice)!;
    base.stage = { id: stage.id, name: stage.name };

    const outcomeChoice = choiceKey(row.outcome) ? outcomeFor.get(choiceKey(row.outcome)) : "none";
    const outcome = outcomeChoice && outcomeChoice !== "none" ? outcomeChoice : null;
    base.outcome = outcome;
    if (!outcome && ended) return skip(CAUSE.closed);

    const date = parseImportDate(row.decisionDate);
    if (date === "invalid") return skip(CAUSE.date(row.decisionDate));
    base.decisionDate = outcome && date ? isoDay(date) : null;

    const rating = ratingForSort(row.screeningSort);
    if (rating === "invalid") return skip(CAUSE.sort(row.screeningSort));
    base.rating = rating;

    const parsed = candidateSchema.safeParse({ name: row.name, email: row.email, phone: row.phone, source: row.source });
    if (!parsed.success) {
      const field = String(parsed.error.issues[0]?.path[0] ?? "name");
      return skip((FIELD_CAUSE[field] ?? FIELD_CAUSE.name)(row));
    }

    if (base.email) {
      if (opts.blockedEmails?.has(base.email)) return skip(CAUSE.adminOnly);
      const existing = people.get(base.email);
      if (existing?.inRole || claimed.has(base.email)) return skip(CAUSE.duplicate);
      if (existing?.archived) return skip(CAUSE.archived);
      claimed.add(base.email);
      if (existing) {
        return { ...base, status: "linked", linkedPerson: { id: existing.id, name: existing.name, otherRoles: existing.otherRoles } };
      }
    }
    return { ...base, status: "create" };
  });

  const counts = { create: 0, linked: 0, skipped: 0 };
  for (const r of rows) counts[r.status === "create" ? "create" : r.status === "linked" ? "linked" : "skipped"] += 1;
  return { role, rows, files: planFiles(entries, rows), counts };
}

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
