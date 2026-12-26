import { safeZipName, type ZipInput } from "@/data/core/zip-stream";
import { getFileStore } from "@/data/platform/files";

/** Story 22.13: the files of a request as entries of one ZIP, read one at a time. */

/** Each name safe in a ZIP and used once: a second "logo.png" is "logo (2).png". */
export function zipNames(names: string[]): string[] {
  const used = new Set<string>();
  return names.map((name) => {
    const safe = safeZipName(name);
    const dot = safe.lastIndexOf(".");
    const [stem, ending] = dot > 0 ? [safe.slice(0, dot), safe.slice(dot)] : [safe, ""];
    let next = safe;
    for (let n = 2; used.has(next.toLowerCase()); n += 1) next = `${stem} (${n})${ending}`;
    used.add(next.toLowerCase());
    return next;
  });
}

export async function* attachmentEntries(files: { name: string; storageKey: string }[]): AsyncGenerator<ZipInput> {
  const names = zipNames(files.map((f) => f.name));
  for (const [i, file] of files.entries()) {
    yield {
      name: names[i]!,
      bytes: async () => {
        const stored = await getFileStore().get(file.storageKey);
        if (!stored) throw new Error("attachment zip: a stored file is missing");
        return stored.body;
      },
    };
  }
}
