// What of a stranger's Word file is unpacked before it is shown.

import { describe, expect, it } from "vitest";
import { MAX_DOCX_GROWTH_BYTES, unzipWithin, zipGrowthWithin } from "@/data/core/zip-size";
import { buildZip } from "../fixtures/docx";
import { damagedWord, lockedWord, oversizedWord, plainResume } from "../fixtures/word-resumes";

describe("unpacking a Word file to show it", () => {
  it("gives every entry of an ordinary file", () => {
    const entries = unzipWithin(plainResume(), MAX_DOCX_GROWTH_BYTES)!;
    expect(new TextDecoder().decode(entries.get("word/document.xml")!)).toContain("Jordan Sample");
  });

  it("gives nothing for a file that unpacks too large, and refuses a damaged or locked one", () => {
    expect(unzipWithin(oversizedWord(), MAX_DOCX_GROWTH_BYTES)).toBeNull();
    expect(zipGrowthWithin(oversizedWord(), MAX_DOCX_GROWTH_BYTES)).toBe(false);
    expect(() => unzipWithin(damagedWord(), MAX_DOCX_GROWTH_BYTES)).toThrow();
    expect(() => unzipWithin(lockedWord(), MAX_DOCX_GROWTH_BYTES)).toThrow();
  });

  it("counts entries that share the same packed bytes, so they cannot add up", () => {
    const zip = buildZip({ a: new Uint8Array(1000) });
    const view = new DataView(zip.buffer);
    const directory = view.getUint32(zip.length - 6, true);
    const entry = zip.slice(directory, zip.length - 22);
    const copies = 50;
    const out = new Uint8Array(directory + entry.length * copies + 22);
    out.set(zip.subarray(0, directory));
    for (let i = 0; i < copies; i++) out.set(entry, directory + i * entry.length);
    out.set(zip.subarray(zip.length - 22), directory + entry.length * copies);
    new DataView(out.buffer).setUint32(out.length - 10, entry.length * copies, true);
    expect(unzipWithin(out, 1000)).toBeNull();
  });
});
