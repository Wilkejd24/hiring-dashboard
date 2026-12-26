"use client";

import { useState, useTransition } from "react";
import { applicationRatings, ratingLabel, type ApplicationRating } from "@/data/hiring/model";
import { setRatingAction } from "../rating-actions";
import { RatingBadge } from "@/components/candidate/badges";

/**
 * Story 17.3: the rating in a list row, chosen in place. The badge is what
 * shows; a native select lies over it, so keyboard and phone work as usual.
 */
export function RatingCell({
  applicationId,
  name,
  rating,
  keepOrder,
}: {
  applicationId: string;
  name: string;
  rating: ApplicationRating | null;
  /** The list is sorted by rating: don't reorder until the next refresh. */
  keepOrder: boolean;
}) {
  const [value, setValue] = useState(rating);
  const [basis, setBasis] = useState(rating);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  // Newer data from the server wins.
  if (basis !== rating) {
    setBasis(rating);
    setValue(rating);
  }

  function save(next: ApplicationRating | null) {
    const before = value;
    setError(null);
    setValue(next);
    start(async () => {
      const result = await setRatingAction(applicationId, next, "", { keepOrder }).catch(() => null);
      if (result?.ok) return;
      setValue(before);
      setError(result ? result.error.message : "Check your connection and try again.");
    });
  }

  return (
    <span className="relative z-10 inline-flex flex-col items-start max-[759px]:items-end">
      <span className="relative inline-flex min-h-8 min-w-8 items-center max-[759px]:min-h-11 max-[759px]:min-w-11 max-[759px]:justify-end">
        <select
          value={value ?? ""}
          disabled={pending}
          onChange={(e) => save((e.target.value || null) as ApplicationRating | null)}
          aria-label={`Rating for ${name}`}
          className="peer absolute inset-0 h-full w-full cursor-pointer appearance-none text-base opacity-0 disabled:cursor-wait"
          data-testid="row-rating"
        >
          <option value="">No rating</option>
          {applicationRatings.map((r) => (
            <option key={r} value={r}>
              {ratingLabel(r)}
            </option>
          ))}
        </select>
        <span aria-hidden="true" className="pointer-events-none rounded-full px-1 py-0.5 peer-hover:bg-surface-sunken peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand">
          <RatingBadge rating={value} />
        </span>
      </span>
      {error ? (
        <span role="alert" className="max-w-44 text-xs font-semibold whitespace-normal text-danger-text">
          Rating not saved. {error}
        </span>
      ) : null}
    </span>
  );
}
