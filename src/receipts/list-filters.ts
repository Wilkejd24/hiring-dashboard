import * as z from "zod";
import { paidByValues } from "./model";
import { parseCents } from "./money";

/**
 * The filters of My receipts, as the old app had them (story 21.12), and the named ones a person keeps. No database:
 * client code may use it.
 */

export const SAVED_FILTER_NAME_MAX = 80;
export const SAVED_FILTERS_MAX = 20;

const day = z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/);

export const listFiltersSchema = z.object({
  q: z.string().max(200),
  /** The tab that is open, or every state. */
  status: z.enum(["to_hand_in", "handed_in", "paid_back", "any"]),
  from: day,
  to: day,
  /** An account number, so that it holds across chart years. */
  account: z.string().max(20),
  vendor: z.string().max(200),
  paidBy: z.enum(["", ...paidByValues]),
  min: z.string().max(20),
  max: z.string().max(20),
  noAccount: z.boolean(),
});
export type ListFilters = z.infer<typeof listFiltersSchema>;

export const NO_FILTERS: ListFilters = { q: "", status: "to_hand_in", from: "", to: "", account: "", vendor: "", paidBy: "", min: "", max: "", noAccount: false };

export const savedFilterSchema = z.object({ name: z.string().trim().min(1).max(SAVED_FILTER_NAME_MAX), filters: listFiltersSchema });
export type SavedFilter = z.infer<typeof savedFilterSchema>;

/** What was stored, as far as it still fits: an entry of another shape is left out. */
export const readSavedFilters = (stored: unknown): SavedFilter[] =>
  (Array.isArray(stored) ? stored : []).flatMap((entry) => {
    const parsed = savedFilterSchema.safeParse(entry);
    return parsed.success ? [parsed.data] : [];
  });

/** How many of the filter sheet's fields are set. The search box shows for itself. */
export const activeFilters = (f: ListFilters) => [f.status === "any", f.from, f.to, f.account, f.vendor, f.paidBy, f.min, f.max, f.noAccount].filter(Boolean).length;

export type Filtered = { vendor: string; date: string | null; totalCents: number | null; paidBy: string; accounts: { number: string }[] };

/** Everything but the search words, which also look at how a row reads. A receipt with no date or total is outside a range of them. */
export function matchesFilters(r: Filtered, f: ListFilters): boolean {
  const [min, max] = [parseCents(f.min), parseCents(f.max)];
  return (
    (!f.from || (r.date !== null && r.date >= f.from)) &&
    (!f.to || (r.date !== null && r.date <= f.to)) &&
    (!f.account || r.accounts.some((a) => a.number === f.account)) &&
    (!f.vendor || r.vendor.toLowerCase().includes(f.vendor.trim().toLowerCase())) &&
    (!f.paidBy || r.paidBy === f.paidBy) &&
    (min === null || (r.totalCents !== null && r.totalCents >= min)) &&
    (max === null || (r.totalCents !== null && r.totalCents <= max)) &&
    (!f.noAccount || r.accounts.length === 0)
  );
}
