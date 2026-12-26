import { unzipSync } from "fflate";
import type { ZipEntry } from "./import-zip-rules";

/**
 * Reads the import ZIP with fflate (AD-22): the listing comes from the ZIP's
 * central directory without inflating anything, and each entry is inflated
 * alone when it is stored, so a 50 MB ZIP fits the Worker's 128 MB memory.
 * Pure: no platform API, so the browser (step 1) and the server use the same code.
 */

export class ZipReadError extends Error {
  constructor() {
    super("The ZIP file can't be read.");
    this.name = "ZipReadError";
  }
}

/** Every entry's path and uncompressed size, in ZIP order. Throws ZipReadError on a file that is not a ZIP. */
export function listZip(bytes: Uint8Array): ZipEntry[] {
  const entries: ZipEntry[] = [];
  try {
    unzipSync(bytes, {
      filter(info) {
        entries.push({ path: info.name, size: info.originalSize });
        return false;
      },
    });
  } catch {
    throw new ZipReadError();
  }
  return entries;
}

/**
 * The bytes of one entry, inflated alone; null when the ZIP has no such entry.
 * fflate inflates into a buffer of the entry's listed size, so an entry that
 * lies about its size cannot grow past it.
 */
export function readZipEntry(bytes: Uint8Array, path: string): Uint8Array | null {
  let found = false;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, {
      filter(info) {
        if (found || info.name !== path) return false;
        found = true;
        return true;
      },
    });
  } catch {
    throw new ZipReadError();
  }
  return files[path] ?? null;
}
