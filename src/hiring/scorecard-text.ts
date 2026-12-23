/** Scorecard limits and labels for browser components: no library imports (the schemas are in `./scorecard-model`). */

export const SCORECARD_ITEMS_MAX = 8;

export const SCORECARD_ITEM_MAX = 80;

export const SCORECARD_COMMENT_MAX = 2000;

export const RECOMMENDATIONS = [
  { id: "strong_yes", label: "Strong yes" },
  { id: "yes", label: "Yes" },
  { id: "unsure", label: "Not sure" },
  { id: "no", label: "No" },
] as const;

export type RecommendationId = (typeof RECOMMENDATIONS)[number]["id"];

export const RATING_LABELS = ["Weak", "Fair", "Good", "Excellent"] as const;

export type Rating = { item: string; rating: number | null };

export const recommendationLabel = (id: RecommendationId) => RECOMMENDATIONS.find((r) => r.id === id)!.label;
