// What the values in an import file mean: stages, outcomes, decision dates and screening sorts.

import type { ImportFile, ImportRow } from "./import-format";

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
