"use client";

import { useState, useTransition } from "react";
import { button } from "@/components/controls/styles";
import { applicationRatings, ratingLabel, type ApplicationRating } from "@/data/hiring/model";
import { setRatingAction } from "../../rating-actions";
import { announceSaved } from "@/components/display/saved-message";
import { ErrorBox } from "@/components/forms/form-messages";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

/** Story 18.2: the rating as one tap each; tapping the chosen one clears it. It does not move on to the next person. */
export function ReviewRating({ applicationId, rating }: { applicationId: string; rating: ApplicationRating | null }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function save(next: ApplicationRating | null) {
    setError(null);
    start(async () => {
      try {
        const result = await setRatingAction(applicationId, next);
        if (result && !result.ok) return setError(result.error.message);
        announceSaved(next ? "Rating set" : "Rating cleared");
      } catch {
        setError(COULD_NOT_SAVE);
      }
    });
  }

  return (
    <div className="mt-2 flex flex-col gap-2">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Your rating">
        {applicationRatings.map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={rating === r}
            disabled={pending}
            onClick={() => save(rating === r ? null : r)}
            className={button({ variant: rating === r ? "primary" : "secondary", size: "sm" })}
          >
            {ratingLabel(r)}
          </button>
        ))}
      </div>
      {error ? <ErrorBox>{error}</ErrorBox> : null}
    </div>
  );
}
