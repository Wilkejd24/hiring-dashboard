import type { SpendingDates, SpendingPeriod } from "@/data/receipts/spending";

/** Mine is the page's own start, so only Everyone is written into the address. */
export function spendingHref(period: SpendingPeriod, category?: string | null, view?: "mine" | "everyone" | null, dates?: SpendingDates): string {
  const query = new URLSearchParams({ period });
  if (period === "custom") {
    if (dates?.from) query.set("from", dates.from);
    if (dates?.to) query.set("to", dates.to);
  }
  if (category) query.set("category", category);
  if (view === "everyone") query.set("view", view);
  return `/receipts/spending?${query}`;
}
