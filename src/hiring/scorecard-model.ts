import { z } from "zod";

/** Interview scorecards (Epic 16 story 5): the shapes and limits the server and the forms share. */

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

/** One thing per line; blank lines and repeats are dropped. */
export function scorecardItemLines(text: string): string[] {
  return [...new Set(text.split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean))];
}

export const scorecardItemsSchema = z
  .string()
  .max(2000, `List up to ${SCORECARD_ITEMS_MAX} things.`)
  .transform(scorecardItemLines)
  .pipe(
    z
      .array(z.string().max(SCORECARD_ITEM_MAX, `Keep each line to ${SCORECARD_ITEM_MAX} characters.`))
      .max(SCORECARD_ITEMS_MAX, `List up to ${SCORECARD_ITEMS_MAX} things.`),
  );

export const scorecardSchema = z.object({
  recommendation: z.enum(["strong_yes", "yes", "unsure", "no"], { error: "Choose a recommendation." }),
  ratings: z.array(z.object({ item: z.string().max(SCORECARD_ITEM_MAX), rating: z.number().int().min(1).max(4).nullable() })).max(SCORECARD_ITEMS_MAX),
  comment: z.string().trim().max(SCORECARD_COMMENT_MAX, `Keep comments to ${SCORECARD_COMMENT_MAX} characters.`),
});
export type ScorecardInput = z.output<typeof scorecardSchema>;
