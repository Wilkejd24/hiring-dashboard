/** Vendor names made comparable, for duplicates and account suggestions (old app, src/lib/vendor.ts). */

const SUFFIXES = /\b(inc|llc|ltd|co|corp|company|the|store|stores)\b/g;
const US_STATES =
  "al ak az ar ca co ct de fl ga hi id il in ia ks ky la me md ma mi mn ms mo mt ne nv nh nj nm ny nc nd oh ok or pa ri sc sd tn tx ut vt va wa wv wi wy".split(
    " ",
  );

/**
 * "STARBUCKS #2231 CHICAGO IL" -> "starbucks"; "Jewel-Osco 3344" -> "jewel osco".
 * Used for duplicate detection and (Phase 3) account learning.
 */
export function normalizeVendor(raw: string): string {
  let s = (raw ?? "").toLowerCase();
  const hasStoreNumber = /#\s*\d+|\b\d{3,}\b/.test(s);
  s = s.replace(/#\s*\d+/g, " ").replace(/\b\d{2,}\b/g, " ");
  s = s.replace(/[^a-z\s]/g, " ").replace(SUFFIXES, " ");
  const words = s.split(/\s+/).filter(Boolean);
  // Drop a trailing US state code. If the name carried a store number (a chain location,
  // e.g. "STARBUCKS #2231 CHICAGO IL"), also drop the city word before it.
  if (words.length >= 2 && US_STATES.includes(words[words.length - 1])) {
    words.pop();
    if (hasStoreNumber && words.length >= 2) words.pop();
  }
  return words.join(" ");
}

/** Default expense name: the vendor alone, never the amount. A model-suggested name is used if given. */
export function defaultName(suggested: string | null | undefined, vendor: string): string {
  const s = suggested?.trim();
  return s ? s : vendor;
}
