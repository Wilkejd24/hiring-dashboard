// Which files an import ZIP may hold, how large it may be, and what a skipped file is told.

import { acceptsByName, cleanFileName, MAX_DOCUMENT_BYTES, MAX_FILE_NAME } from "./document-types";
import { extensionOf, withoutExtension } from "./import-file-matching";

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
