"use client";

import { useState, useTransition } from "react";
import { applicationRatings, ratingLabel, type ApplicationRating } from "@/src/hiring/model";
import { setRatingAction, type FormState } from "../../../actions";
import { RatingBadge } from "../../../badges";
import { announceSaved, ErrorBox } from "../../../ui";

/**
 * E07-REQ-09 (was E02-UX-57..60): for the hiring manager and admins, the
 * rating as a dropdown (choosing one sets and saves it; "No rating" clears
 * it); for interviewers, the rating as a badge. The rating never orders or
 * filters work.
 */
export function RatingControl({
  applicationId,
  rating,
  canRate,
}: {
  applicationId: string;
  rating: ApplicationRating | null;
  canRate: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  if (!canRate) {
    return (
      <div className="flex flex-wrap items-center gap-2" data-testid="rating-readonly">
        <span className="eyebrow">Rating</span>
        {rating ? (
          <>
            <RatingBadge rating={rating} /> <span className="text-sm text-[#6d6a66]">· set by the hiring manager</span>
          </>
        ) : (
          <span className="text-sm text-[#6d6a66]">No rating</span>
        )}
      </div>
    );
  }

  function save(next: ApplicationRating | null) {
    setError(null);
    startTransition(async () => {
      let result: FormState;
      try {
        result = await setRatingAction(applicationId, next);
      } catch {
        setError("Couldn't save. Check your connection and try again.");
        return;
      }
      if (result?.ok) announceSaved(next ? "Rating set" : "Rating cleared");
      else if (result) setError(result.error.message);
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <label className="eyebrow" htmlFor="rating-select">
          Rating
        </label>
        <select
          id="rating-select"
          value={rating ?? ""}
          disabled={pending}
          onChange={(e) => save((e.target.value || null) as ApplicationRating | null)}
          className="rounded-md border border-charcoal bg-white px-2.5 py-1.5 text-sm font-semibold text-charcoal disabled:cursor-wait"
          data-testid="rating-select"
        >
          <option value="">No rating</option>
          {applicationRatings.map((r) => (
            <option key={r} value={r}>
              {ratingLabel(r)}
            </option>
          ))}
        </select>
      </div>
      {error ? <ErrorBox>{error}</ErrorBox> : null}
    </div>
  );
}
