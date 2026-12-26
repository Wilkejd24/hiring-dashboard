// Matches the files of an import ZIP to the candidates by name.

// ---------------------------------------------------------------- names and files

/**
 * AD-22: NFKC, lowercase, runs of spaces, `_`, `-`, `.` and `,` become one
 * space, trimmed. "Solis-Hartwell, Marina - Resume" → "solis hartwell marina resume".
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
