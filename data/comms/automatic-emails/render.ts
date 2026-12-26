// Fills an automatic email's fields in, from the saved wording or the built-in text (browser and server).

import type { AutoValues } from "./fields";
import { AUTO_EMAIL_SUBJECT_MAX } from "./checks";
import { type AutoEmailKey, defaultTemplate } from "./wording";

// ---------------------------------------------------------------------------
// Rendering

const FIELD_TOKEN = /\{([a-z_]+)\}/g;

function valueOf(values: AutoValues, name: string): string {
  return Object.hasOwn(values, name) ? ((values as Record<string, string | undefined>)[name] ?? "") : "";
}

/**
 * Fills the fields in one pass: a missing or unknown field is blank, and a value is never read for fields itself
 * (a note holding "{role}" stays as typed). When a line holds only empty fields, or is a label ending in a colon
 * whose fields are all empty, the line is left out and the blank lines left next to each other become one.
 */
export function renderAutoText(text: string, values: AutoValues): string {
  let dropped = false;
  const out: string[] = [];
  for (const line of text.replace(/\r\n?/g, "\n").split("\n")) {
    const names = [...line.matchAll(FIELD_TOKEN)].map((m) => m[1]);
    if (names.length === 0) {
      out.push(line);
      continue;
    }
    const rest = line.replace(FIELD_TOKEN, "").trim();
    if (names.every((n) => valueOf(values, n) === "") && (rest === "" || rest.endsWith(":"))) {
      dropped = true;
      continue;
    }
    out.push(line.replace(FIELD_TOKEN, (_, n: string) => valueOf(values, n)));
  }
  let result = out.join("\n");
  if (dropped) result = result.replace(/\n{3,}/g, "\n\n");
  return result.replace(/\n+$/, "");
}

/** A subject on one line (any run of whitespace is one space), at most 200 characters (cut with "…"). */
export function renderAutoSubject(text: string, values: AutoValues): string {
  const subject = renderAutoText(text, values).replace(/\s+/g, " ").trim();
  const chars = [...subject];
  return chars.length <= AUTO_EMAIL_SUBJECT_MAX ? subject : `${chars.slice(0, AUTO_EMAIL_SUBJECT_MAX - 1).join("").trimEnd()}…`;
}

/** The email for `key`: the saved override or, with none, the default, filled with `values`. */
export function renderAutoEmail(key: AutoEmailKey, template: { subject: string; body: string } | null | undefined, values: AutoValues): { subject: string; body: string } {
  const t = template ?? defaultTemplate(key);
  const d = defaultTemplate(key);
  // Wording that fills in to nothing (every field blank) falls back to the default, so a message is never empty.
  return { subject: renderAutoSubject(t.subject, values) || renderAutoSubject(d.subject, values), body: renderAutoText(t.body, values) || renderAutoText(d.body, values) };
}
