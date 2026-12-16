/**
 * The browser's file checks before a form with uploads is sent (apply form and
 * `/my` steps). Pure: safe in client components and testable in Node.
 *
 * Desktop and phone Safari reject `fetch` with "Load failed" before anything
 * is sent when a chosen file can't be read, for example an iCloud Drive file
 * that is only a placeholder on the device ("Optimize Mac Storage"), or one
 * moved or edited after it was chosen. Reading each file first finds that case,
 * so the applicant gets a message next to the file instead of a vague
 * connection error, and what they typed stays on the page.
 */

export const FILE_UNREADABLE =
  "We couldn't open this file. If it's in iCloud Drive, download it to this device first (or save a copy to your desktop or phone), then choose it again.";

export const SEND_FAILED =
  "We couldn't send it. If you attached a file from iCloud, save it to this device first and try again. Otherwise check your connection and try again. What you typed is still here.";

/** Drops empty file entries: a file input with nothing chosen posts a zero-byte file, which some browsers fail to send. */
export function dropEmptyFiles(data: FormData): void {
  for (const key of [...new Set(data.keys())]) {
    const values = data.getAll(key);
    if (!values.some((v) => typeof v !== "string" && v.size === 0)) continue;
    data.delete(key);
    for (const v of values) if (typeof v === "string" || v.size > 0) data.append(key, v);
  }
}

/** The field names whose chosen file can't be read on this device (each file is read once, in full). */
export async function unreadableFileFields(data: FormData): Promise<string[]> {
  const out: string[] = [];
  for (const [key, value] of data.entries()) {
    if (typeof value === "string") continue;
    try {
      await value.arrayBuffer();
    } catch {
      if (!out.includes(key)) out.push(key);
    }
  }
  return out;
}
