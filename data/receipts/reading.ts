import { isDate } from "./mileage";
import { PAYMENT_MAX, VENDOR_MAX } from "./model";
import { parseCents } from "./money";
import { normalizeVendor } from "./vendor";

/** What one reading of a receipt answers, and how it becomes a draft's fields (old app, src/lib/{extract,expenses}.ts). */

export const confidenceFields = ["vendor", "date", "subtotal", "tax", "tip", "total", "payment_method", "card_last4", "line_items"] as const;
export type ConfidenceField = (typeof confidenceFields)[number];
export type Confidence = "high" | "medium" | "low";

export type Extraction = {
  vendor: string | null;
  date: string | null;
  subtotal: number | null;
  tax: number | null;
  tip: number | null;
  total: number | null;
  currency: string | null;
  payment_method: string | null;
  card_last4: string | null;
  line_items: { description: string; qty: number | null; amount: number | null }[];
  suggested_name: string | null;
  /** Account numbers from the chart sent with the request, best first. */
  accounts: string[];
  confidence: Record<ConfidenceField, Confidence>;
};

/** Amounts over ten million dollars are not receipts; they would also not fit the column. */
const MAX_CENTS = 1_000_000_000;
export const cents = (value: number | string | null): number | null => {
  const c = parseCents(value);
  return c === null || Math.abs(c) > MAX_CENTS ? null : c;
};

/** Line items, tax and tip that do not add up to the total by more than $0.02 and 1%. Flags, never changes. */
export function totalsDifference(lines: (number | null)[], subtotal: number | null, tax: number | null, tip: number | null, total: number | null): number | null {
  const items = lines.filter((c): c is number => c !== null);
  const base = items.length > 0 ? items.reduce((a, b) => a + b, 0) : subtotal;
  if (base === null || total === null) return null;
  const diff = base + (tax ?? 0) + (tip ?? 0) - total;
  return Math.abs(diff) > Math.max(2, Math.round(Math.abs(total) * 0.01)) ? diff : null;
}

export type ReadingFlags = { modelAccounts: string[]; totalsDifference: number | null };

/** The values a reading puts on a draft: only what it could read. */
export function draftFromReading(x: Extraction) {
  const vendor = (x.vendor ?? "").trim().slice(0, VENDOR_MAX);
  const lines = x.line_items.slice(0, 100).map((l) => ({ description: l.description.slice(0, 300), quantity: l.qty, amountCents: cents(l.amount) }));
  const subtotalCents = cents(x.subtotal);
  const taxCents = cents(x.tax);
  const tipCents = cents(x.tip);
  const totalCents = cents(x.total);
  const last4 = (x.card_last4 ?? "").replace(/\D/g, "").slice(-4);
  const flags: ReadingFlags = {
    modelAccounts: x.accounts.slice(0, 3),
    totalsDifference: totalsDifference(lines.map((l) => l.amountCents), subtotalCents, taxCents, tipCents, totalCents),
  };
  return {
    fields: {
      vendor,
      vendorNormalized: normalizeVendor(vendor),
      name: (x.suggested_name ?? "").trim().slice(0, VENDOR_MAX) || vendor,
      date: x.date && isDate(x.date) ? x.date : null,
      subtotalCents,
      taxCents,
      tipCents,
      totalCents,
      currency: /^[A-Z]{3}$/.test(x.currency ?? "") ? x.currency! : "USD",
      paymentMethod: x.payment_method?.trim().slice(0, PAYMENT_MAX) || null,
      cardLast4: last4.length === 4 ? last4 : null,
      confidence: x.confidence as Record<string, unknown>,
      flags: [flags] as unknown[],
    },
    lines,
  };
}
