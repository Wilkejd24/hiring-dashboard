/**
 * Makes a stranger's Word file safe to draw: the unpacked size is checked before anything else reads it, tracked
 * deletions are taken out, and it is packed again from exactly what was checked.
 */

import { zipSync } from "fflate";
import { MAX_DOCX_GROWTH_BYTES, unzipWithin } from "@/data/core/zip-size";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

/** Takes out what was deleted or moved away with tracking on, and keeps where it was moved to. */
function withoutDeletions(xml: string): string {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.querySelector("parsererror")) throw new Error("word: bad part");
  const all = (name: string) => Array.from(doc.getElementsByTagNameNS(W, name));
  // A deleted table row says so in its own properties.
  for (const properties of all("trPr")) {
    if (properties.getElementsByTagNameNS(W, "del").length) properties.parentElement?.remove();
  }
  for (const gone of [...all("del"), ...all("moveFrom")]) gone.remove();
  for (const moved of all("moveTo")) moved.replaceWith(...Array.from(moved.childNodes));
  return new XMLSerializer().serializeToString(doc);
}

/** The file to draw. Throws when it is damaged, locked with a password, or too large once unpacked. */
export function openWord(bytes: Uint8Array): Uint8Array {
  const entries = unzipWithin(bytes, MAX_DOCX_GROWTH_BYTES);
  if (!entries) throw new Error("word: too large unpacked");
  const parts: Record<string, Uint8Array> = {};
  for (const [name, content] of entries) {
    const changes = /^word\/[^/]+\.xml$/.test(name) && /<w:(del|moveFrom|moveTo)\b/.test(new TextDecoder().decode(content));
    parts[name] = changes ? new TextEncoder().encode(withoutDeletions(new TextDecoder().decode(content))) : content;
  }
  return zipSync(parts, { level: 0 });
}
