import type { SpendingPeriod } from "@/src/receipts/spending";

export function spendingHref(period: SpendingPeriod, category?: string | null, view?: "mine" | "everyone" | null): string {
  const query = new URLSearchParams({ period });
  if (category) query.set("category", category);
  if (category && view) query.set("view", view);
  return `/receipts/spending?${query}`;
}
