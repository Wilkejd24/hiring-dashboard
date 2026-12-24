import type { SpendingPeriod } from "@/src/receipts/spending";

/** Mine is the page's own start, so only Everyone is written into the address. */
export function spendingHref(period: SpendingPeriod, category?: string | null, view?: "mine" | "everyone" | null): string {
  const query = new URLSearchParams({ period });
  if (category) query.set("category", category);
  if (view === "everyone") query.set("view", view);
  return `/receipts/spending?${query}`;
}
