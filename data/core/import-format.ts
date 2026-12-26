import { cleanFileName } from "./document-types";
import { parseCsv } from "./csv";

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
