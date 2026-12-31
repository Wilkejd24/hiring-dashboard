// The made-up files the documents spec uploads.

import { mkdir, open, writeFile } from "node:fs/promises";
import { buildDocx } from "../fixtures/docx";

export const pdf = (text: string) => Buffer.from(`%PDF-1.4\n% ${text}\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n`);
export const DOCX = Buffer.from(buildDocx("A made-up cover letter."));
export const ODT = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from("mimetype")]);
export const EXE = Buffer.concat([Buffer.from("MZ"), Buffer.alloc(64)]);
// A 1x1 PNG.
export const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
export const FIXTURES = ".data/e2e-fixtures";
/** Files on disk: a 60 MB file is too big to hand to the browser as a buffer (and is never uploaded). */
export async function fixtures(files: Record<string, Buffer>, big: string): Promise<string[]> {
  await mkdir(FIXTURES, { recursive: true });
  const paths: string[] = [];
  for (const [name, content] of Object.entries(files)) {
    await writeFile(`${FIXTURES}/${name}`, content);
    paths.push(`${FIXTURES}/${name}`);
  }
  const handle = await open(`${FIXTURES}/${big}`, "w");
  await handle.truncate(60 * 1024 * 1024);
  await handle.close();
  return [...paths.slice(0, 3), `${FIXTURES}/${big}`, ...paths.slice(3)];
}
