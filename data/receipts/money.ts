/** Money is whole cents (old app, src/lib/money.ts). */

/** Parse user/model input like "$14.27", "1,234.5" into integer cents. Returns null if not a number. */
export function parseCents(input: unknown): number | null {
  if (input === null || input === undefined || input === "") return null;
  if (typeof input === "number") return Number.isFinite(input) ? Math.round(input * 100) : null;
  const s = String(input).replace(/[$,\s]/g, "");
  if (!/^-?\d*\.?\d+$/.test(s)) return null;
  return Math.round(parseFloat(s) * 100);
}

export function formatCents(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return "";
  const neg = cents < 0;
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100).toLocaleString("en-US");
  return `${neg ? "-" : ""}$${dollars}.${String(abs % 100).padStart(2, "0")}`;
}

/** Plain decimal string for form inputs, e.g. 1427 -> "14.27". */
export function centsToInput(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return "";
  return (cents / 100).toFixed(2);
}
