import { z } from "zod";
import { SCORECARD_ITEMS_MAX, SCORECARD_ITEM_MAX, SCORECARD_COMMENT_MAX } from "./scorecard-text";
export * from "./scorecard-text";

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
