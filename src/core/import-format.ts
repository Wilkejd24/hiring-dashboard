import { acceptsByName, cleanFileName, MAX_DOCUMENT_BYTES, MAX_FILE_NAME } from "./document-types";

/**
 * The import file and ZIP rules (E02-REQ-33..36, 57, 58, 62..69, AD-21..23).
 * One rule set for the browser (step 1 and 2) and the server (preview and
 * confirm), so they never disagree. Pure: no database, no Node APIs, safe in
 * client components.
 */

// ---------------------------------------------------------------- columns

/** The published import columns, in order (PRD rules table, decided 2026-12-14). */
export const IMPORT_COLUMNS = [
  "name",
  "email address",
  "phone",
  "source",
  "stage",
  "outcome",
  "decision date",
  "screening sort",
] as const;
export type ImportColumn = (typeof IMPORT_COLUMNS)[number];

/** "Download the import columns": the header line as a CSV file. */
export const IMPORT_COLUMNS_CSV = `${IMPORT_COLUMNS.join(",")}\r\n`;

/** The most a CSV file may weigh, and the most rows it may hold. */
export const MAX_CSV_BYTES = 2 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 2000;

/** Other spellings an export may use for a column header (compared after `headerKey`). */
const HEADER_ALIASES: Record<string, ImportColumn> = {
  name: "name",
  "full name": "name",
  "candidate name": "name",
  "applicant name": "name",
  email: "email address",
  "email address": "email address",
  "e mail": "email address",
  "e mail address": "email address",
  phone: "phone",
  "phone number": "phone",
  source: "source",
  stage: "stage",
  status: "stage",
  outcome: "outcome",
  "decision date": "decision date",
  "decided on": "decision date",
  "date decided": "decision date",
  "screening sort": "screening sort",
  sort: "screening sort",
  screening: "screening sort",
};

function headerKey(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s_\-.]+/g, " ")
    .trim();
}

// ---------------------------------------------------------------- CSV

/**
 * RFC 4180: comma-separated, fields in double quotes may hold commas, quotes
 * (doubled) and line breaks; CRLF or LF line ends; a leading BOM is dropped.
 * Returns each record as its fields. A record of one empty field (a blank
 * line, a trailing newline) is dropped.
 */
export function parseCsv(text: string): string[][] {
  const input = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const records: string[][] = [];
  let record: string[] = [];
  let field = "";
  let quoted = false;
  let i = 0;
  const endRecord = () => {
    record.push(field);
    field = "";
    if (!(record.length === 1 && record[0] === "")) records.push(record);
    record = [];
  };
  while (i < input.length) {
    const c = input[i];
    if (quoted) {
      if (c === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        quoted = false;
        i += 1;
        continue;
      }
      field += c;
      i += 1;
      continue;
    }
    if (c === '"' && field === "") {
      quoted = true;
      i += 1;
    } else if (c === ",") {
      record.push(field);
      field = "";
      i += 1;
    } else if (c === "\r" || c === "\n") {
      endRecord();
      i += c === "\r" && input[i + 1] === "\n" ? 2 : 1;
    } else {
      field += c;
      i += 1;
    }
  }
  if (field !== "" || record.length > 0) endRecord();
  return records;
}

/** One data row of the import file. `line` is its row number in the file (the header is row 1). */
export type ImportRow = {
  line: number;
  name: string;
  email: string;
  phone: string;
  source: string;
  stage: string;
  outcome: string;
  decisionDate: string;
  screeningSort: string;
};

export type ImportFile = {
  rows: ImportRow[];
  /** Which published columns the file has. */
  columns: ImportColumn[];
};

export type ImportFileResult = { ok: true; file: ImportFile } | { ok: false; message: string };

const FIELD: Record<ImportColumn, keyof Omit<ImportRow, "line">> = {
  name: "name",
  "email address": "email",
  phone: "phone",
  source: "source",
  stage: "stage",
  outcome: "outcome",
  "decision date": "decisionDate",
  "screening sort": "screeningSort",
};

/** E02-UX-80: what step 1 says about a file that is not a readable CSV. */
export function notCsvMessage(fileName: string): string {
  return `“${cleanFileName(fileName) || "The file"}” isn't a CSV file. Export as CSV and try again.`;
}

/**
 * Reads the import CSV: a header row naming at least the name column, then
 * one row per candidate. Unknown columns are ignored; every value is trimmed.
 */
export function readImportCsv(text: string, fileName = "file.csv"): ImportFileResult {
  const notCsv = { ok: false as const, message: notCsvMessage(fileName) };
  if (text.includes("\u0000")) return notCsv;
  const records = parseCsv(text);
  if (records.length === 0) return notCsv;
  const header = records[0].map((h) => HEADER_ALIASES[headerKey(h)] ?? null);
  if (!header.includes("name")) return notCsv;
  const seen = new Set<ImportColumn>();
  for (const h of header) {
    if (!h) continue;
    if (seen.has(h)) return { ok: false, message: `The file has two “${h}” columns. Keep one and try again.` };
    seen.add(h);
  }
  if (records.length - 1 > MAX_IMPORT_ROWS) {
    return { ok: false, message: `The file has more than ${MAX_IMPORT_ROWS.toLocaleString("en-US")} rows. Split it and import each part.` };
  }
  const rows: ImportRow[] = [];
  records.slice(1).forEach((record, index) => {
    const row: ImportRow = { line: index + 2, name: "", email: "", phone: "", source: "", stage: "", outcome: "", decisionDate: "", screeningSort: "" };
    header.forEach((column, at) => {
      if (column) row[FIELD[column]] = (record[at] ?? "").trim();
    });
    // A row of only commas is a blank line in a spreadsheet export.
    if (record.every((v) => v.trim() === "")) return;
    rows.push(row);
  });
  return { ok: true, file: { rows, columns: IMPORT_COLUMNS.filter((c) => seen.has(c)) } };
}

// ---------------------------------------------------------------- stage and outcome choices

/**
 * E02-UX-83: whether the file names stages (a stage column with at least one
 * value). A file that names none puts every row in the role's first stage.
 */
export function namesStages(file: ImportFile): boolean {
  return file.columns.includes("stage") && file.rows.some((r) => r.stage.trim() !== "");
}

/** E02-UX-82a: whether the file names outcomes (an outcome column with at least one value). */
export function namesOutcomes(file: ImportFile): boolean {
  return file.columns.includes("outcome") && file.rows.some((r) => r.outcome.trim() !== "");
}

/** The key a file stage or outcome is grouped by: trimmed, case ignored. */
export function choiceKey(value: string): string {
  return value.trim().normalize("NFKC").toLowerCase();
}

export type DistinctValue = { key: string; label: string; count: number };

/** E02-UX-81: each distinct value of a column with its row count, in first-seen order. */
export function distinctValues(rows: ImportRow[], field: "stage" | "outcome"): DistinctValue[] {
  const found = new Map<string, DistinctValue>();
  for (const row of rows) {
    const key = choiceKey(row[field]);
    const entry = found.get(key);
    if (entry) entry.count += 1;
    else found.set(key, { key, label: row[field].trim(), count: 1 });
  }
  return [...found.values()];
}

/** A file stage goes to a role stage id, or its rows are not imported. */
export const SKIP_STAGE = "skip";
export type StageChoice = string; // a stage id, or SKIP_STAGE

export const outcomeChoices = ["declined", "withdrew", "hired", "none"] as const;
export type OutcomeChoice = (typeof outcomeChoices)[number];

/** E02-UX-82: the role stage pre-selected for a file stage: same name, case ignored. */
export function preselectStage(fileStage: string, stages: readonly { id: string; name: string }[]): string | null {
  const key = choiceKey(fileStage);
  return stages.find((s) => choiceKey(s.name) === key)?.id ?? null;
}

/** E02-UX-82a: an outcome pre-selected only when its name is the outcome's own (case ignored). */
export function preselectOutcome(fileOutcome: string): OutcomeChoice | null {
  const key = choiceKey(fileOutcome);
  if (key === "") return "none";
  if (key === "declined") return "declined";
  if (key === "withdrew" || key === "withdrawn") return "withdrew";
  if (key === "hired") return "hired";
  return null;
}

/** AD-21 / Design notes: the reason an imported outcome is stored with. */
export function importedOutcomeReason(fileValue: string): string {
  return `Imported: “${fileValue.trim()}”`;
}

// ---------------------------------------------------------------- dates and sorts

/**
 * Decision dates read as `YYYY-MM-DD` or `M/D/YYYY` and are stored at 12:00
 * UTC, so the day shows the same in the church's time zone. Blank is null;
 * anything else, or a day that does not exist, is "invalid".
 */
export function parseImportDate(raw: string): Date | null | "invalid" {
  const text = raw.trim();
  if (text === "") return null;
  let y: number, m: number, d: number;
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  if (match) {
    [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  } else {
    match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
    if (!match) return "invalid";
    [m, d, y] = [Number(match[1]), Number(match[2]), Number(match[3])];
  }
  if (y < 1900 || y > 2999 || m < 1 || m > 12 || d < 1 || d > 31) return "invalid";
  const date = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  if (date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return "invalid";
  return date;
}

/** E02-REQ-62, AD-22: Assist AI's screening sort to a rating. Never Top candidate. */
export type ImportRating = "strong" | "maybe" | "not_a_fit";

export function ratingForSort(raw: string): ImportRating | null | "invalid" {
  switch (choiceKey(raw)) {
    case "":
      return null;
    case "advance":
      return "strong";
    case "maybe":
      return "maybe";
    case "pass":
      return "not_a_fit";
    default:
      return "invalid";
  }
}

// ---------------------------------------------------------------- names and files

/**
 * AD-22: NFKC, lowercase, runs of spaces, `_`, `-`, `.` and `,` become one
 * space, trimmed. "Perri-Buechner, Victoria - Resume" → "perri buechner victoria resume".
 */
export function normalizeName(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s_\-.,]+/g, " ")
    .trim();
}

/**
 * AD-22: a candidate's name forms: "first last" and every "last first"
 * rotation of its tokens ("mary ann smith" → also "ann smith mary", "smith mary ann").
 */
export function nameForms(name: string): string[] {
  const tokens = normalizeName(name).split(" ").filter(Boolean);
  if (tokens.length === 0) return [];
  const forms = [tokens.join(" ")];
  for (let i = 1; i < tokens.length; i += 1) forms.push([...tokens.slice(i), ...tokens.slice(0, i)].join(" "));
  return [...new Set(forms)];
}

/** "Sam Rivera resume.pdf" → "Sam Rivera resume"; a name with no dot is kept whole. */
export function withoutExtension(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  return dot > 0 ? fileName.slice(0, dot) : fileName;
}

export function extensionOf(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  return dot > 0 ? fileName.slice(dot + 1).toLowerCase() : "";
}

export type MatchCandidate = { rowIndex: number; forms: string[] };

/**
 * AD-22, E02-REQ-63: the row indexes whose name the file's normalized base
 * name (extension removed) begins with, followed by a space or the end.
 */
export function matchFile(fileName: string, candidates: readonly MatchCandidate[]): number[] {
  const base = normalizeName(withoutExtension(fileName));
  if (!base) return [];
  const matched: number[] = [];
  for (const c of candidates) {
    if (c.forms.some((f) => base === f || base.startsWith(`${f} `))) matched.push(c.rowIndex);
  }
  return matched;
}

// ---------------------------------------------------------------- ZIP

/** Decided 2026-12-14: the Worker's 128 MB memory, not the request limit, sets it. */
export const MAX_ZIP_BYTES = 50 * 1024 * 1024;
export const MAX_ZIP_FILES = 200;
export const ZIP_LIMIT_LABEL = "50 MB";

/** One file in the ZIP: its path inside the ZIP and its uncompressed size. */
export type ZipEntry = { path: string; size: number };

/**
 * AD-22: the base name of a ZIP entry, or null when the entry is skipped
 * silently: a folder, anything under `__MACOSX/`, or a name starting with ".".
 */
export function zipEntryBaseName(path: string): string | null {
  if (path.endsWith("/") || path.endsWith("\\")) return null;
  const parts = path.split(/[\\/]/);
  if (parts.some((p) => p === "__MACOSX")) return null;
  const base = cleanFileName(parts[parts.length - 1] ?? "");
  if (!base || base.startsWith(".")) return null;
  return base;
}

/** The files of a ZIP listing that count: no folders, `__MACOSX/` or dot files. */
export function zipFiles(entries: readonly ZipEntry[]): (ZipEntry & { name: string })[] {
  const files: (ZipEntry & { name: string })[] = [];
  for (const e of entries) {
    const name = zipEntryBaseName(e.path);
    if (name) files.push({ ...e, name });
  }
  return files;
}

/** Step 1 and the server: a ZIP over the limits is refused before anything else. Null when within them. */
export function zipLimitProblem(zipBytes: number, entries: readonly ZipEntry[] | null): string | null {
  if (zipBytes > MAX_ZIP_BYTES) return `The ZIP file is larger than the ${ZIP_LIMIT_LABEL} limit. Download fewer files and try again.`;
  if (entries && zipFiles(entries).length > MAX_ZIP_FILES) {
    return `The ZIP file holds more than ${MAX_ZIP_FILES} files. Download fewer files and try again.`;
  }
  return null;
}

export const IMPORT_TYPE_MESSAGE = "Not a PDF, Word, OpenDocument, text, HTML, JPEG or PNG file.";

/** AD-23: Indeed application pages; accepted only inside the import ZIP. */
export function isHtmlName(fileName: string): boolean {
  const ext = extensionOf(fileName);
  return ext === "html" || ext === "htm";
}

/** AD-23: `<base name> (Indeed application).txt`, the base shortened to fit 255 characters. */
export function indeedTextName(fileName: string): string {
  const suffix = " (Indeed application).txt";
  const base = withoutExtension(cleanFileName(fileName));
  return `${base.slice(0, Math.max(1, MAX_FILE_NAME - suffix.length))}${suffix}`;
}

/**
 * E02-REQ-66: the cause a ZIP file is skipped for by its name and size (S2's
 * type and size check, plus `.html`/`.htm`), or null when it may be imported.
 */
export function zipFileProblem(fileName: string, size: number): string | null {
  if (isHtmlName(fileName)) {
    if (size > MAX_DOCUMENT_BYTES) return "Larger than the 25 MB limit.";
    if (size <= 0) return "The file is empty.";
    return null;
  }
  const check = acceptsByName(fileName, size);
  if (check.ok) return null;
  return check.reason === "type" ? IMPORT_TYPE_MESSAGE : check.message;
}
