"use server";

// The server action that sets or clears a candidate's rating.

import { setRating } from "@/data/access/moves";
import { bare, guarded, revalidateHiring, type FormState } from "../../../data/access/hiring-action-guard";
import { actor } from "@/data/access/staff-actor";

/** E02-REQ-25, E02-UX-57, 58: one click sets the rating; null clears it. */
export async function setRatingAction(applicationId: string, rating: string | null, note = "", { keepOrder = false } = {}): Promise<FormState> {
  const who = await actor();
  const result = await guarded(() => setRating(who, applicationId, { rating, note }));
  // Story 17.3: a list sorted by rating keeps its order until the next refresh, so the row doesn't jump away.
  if (result.ok && !keepOrder) revalidateHiring();
  return bare(result);
}
