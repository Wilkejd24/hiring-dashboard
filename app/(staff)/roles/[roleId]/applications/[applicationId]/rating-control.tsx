"use client";

import { useState, useTransition } from "react";
import { applicationRatings, ratingLabel, type ApplicationRating } from "@/src/hiring/model";
import { setRatingAction, type FormState } from "../../../actions";
import { RatingBadge } from "../../../badges";
import { announceSaved, ErrorBox } from "../../../ui";

/**
 * E02-UX-57..60: for the hiring manager and admins, a segmented radio group
 * (one click sets and saves) and Clear; for interviewers, the rating as a badge.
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
      <div className="flex flex-wrap items-center gap-3">
        <span className="eyebrow" id="rating-label">
          Rating
        </span>
        <div
          role="radiogroup"
          aria-labelledby="rating-label"
          className="inline-flex overflow-hidden rounded-md border border-charcoal"
          onKeyDown={(e) => {
            if (!["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp"].includes(e.key)) return;
            e.preventDefault();
            const all = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>("[role=radio]"));
            const i = all.indexOf(document.activeElement as HTMLButtonElement);
            const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : -1;
            all[(i + step + all.length) % all.length]?.focus();
          }}
        >
          {applicationRatings.map((r, i) => {
            const on = rating === r;
            return (
              <button
                key={r}
                type="button"
                role="radio"
                aria-checked={on}
                tabIndex={on || (rating === null && i === 0) ? 0 : -1}
                disabled={pending}
                onClick={() => {
                  if (!on) save(r);
                }}
                className={`border-r border-alabaster px-2.5 py-1.5 text-[13px] last:border-r-0 disabled:cursor-wait ${
                  on ? "bg-terracotta font-bold text-white enabled:hover:bg-terracotta-hover" : "bg-white font-semibold text-charcoal enabled:hover:bg-alabaster"
                }`}
              >
                {ratingLabel(r)}
              </button>
            );
          })}
        </div>
        {rating ? (
          <button
            type="button"
            className="text-[13px] font-semibold text-charcoal underline underline-offset-4 disabled:cursor-not-allowed"
            disabled={pending}
            onClick={() => save(null)}
          >
            Clear
          </button>
        ) : null}
      </div>
      {error ? <ErrorBox>{error}</ErrorBox> : null}
    </div>
  );
}
