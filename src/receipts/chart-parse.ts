import { ACCOUNT_NUMBER } from "./model";

export interface ParsedAccount {
  number: string;
  name: string;
  group: string | null;
}
export interface ParseResult {
  accounts: ParsedAccount[];
  headings: string[];
  duplicates: { number: string; kept: string; skipped: string }[];
  ignoredLines: number;
}

const NUM = ACCOUNT_NUMBER;

/** Minimal CSV line splitter (handles quotes and doubled quotes). */
export function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ",") { out.push(cur); cur = ""; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

const clean = (s: string) => s.replace(/\s+/g, " ").trim();

/**
 * Accepts a CSV export or a pasted list. Recognised line shapes:
 *   5603,,Hospitality            (number + name in any later cell; empty cells ignored)
 *   5603<TAB>Hospitality
 *   5603 - Hospitality / 5603 Hospitality / 5603: Hospitality
 *   Expenses                     (a line with no number = section heading)
 * Account numbers stay TEXT (e.g. "5050.1"). If a number repeats, the first one wins
 * and the repeat is reported in `duplicates`.
 */
export function parseChart(text: string): ParseResult {
  const accounts: ParsedAccount[] = [];
  const headings: string[] = [];
  const duplicates: ParseResult["duplicates"] = [];
  const seen = new Map<string, string>();
  let ignored = 0;
  let section: string | null = null;
  let parent: { number: string; name: string } | null = null;
  let afterBlank = true; // a blank row (or heading) before an account marks the start of a block

  for (const raw of text.replace(/^﻿/, "").split(/\r?\n/)) {
    if (!raw.trim()) { afterBlank = true; continue; }
    const cells = (raw.includes("\t") ? raw.split("\t") : splitCsvLine(raw)).map(clean).filter(Boolean);
    if (cells.length === 0) { afterBlank = true; continue; }

    let number: string | null = null;
    let name = "";
    if (NUM.test(cells[0])) {
      number = cells[0];
      name = cells.slice(1).join(" ");
    } else {
      // A name may itself hold a comma ("6120 - Hospitality, Events"), so a comma line is also read whole.
      const whole = cells.length === 1 ? cells[0] : raw.includes("\t") ? "" : clean(raw).replace(/[,\s]+$/, "");
      const m = whole.match(/^(\d+(?:\.\d+)?)\s*[-–—:.]?\s+(.+)$/);
      if (m) { number = m[1]; name = m[2]; }
    }

    if (number === null) {
      // header row like "Account Number, Name" -> ignore; otherwise a section heading
      if (cells.length > 1 && /(number|acct|account|code)/i.test(cells[0])) { ignored++; continue; }
      if (cells.length === 1) {
        section = cells[0];
        parent = null;
        afterBlank = true;
        headings.push(section);
      } else ignored++;
      continue;
    }
    if (!name) { ignored++; continue; }

    const prior = seen.get(number);
    if (prior !== undefined) {
      duplicates.push({ number, kept: prior, skipped: name });
      continue;
    }
    seen.set(number, name);

    // In an "Expenses" section, a round number (5000, 5100, 5150 ...) that starts a block
    // (right after a blank row) is a parent group for the accounts that follow it.
    const isRound = !number.includes(".") && Number(number) % 50 === 0;
    const inExpenses = section !== null && /expense/i.test(section);
    if (isRound && inExpenses && afterBlank) parent = { number, name };
    afterBlank = false;
    const group = inExpenses && parent && parent.number !== number ? `${parent.number} ${parent.name}` : section;
    accounts.push({ number, name, group });
  }
  return { accounts, headings, duplicates, ignoredLines: ignored };
}
