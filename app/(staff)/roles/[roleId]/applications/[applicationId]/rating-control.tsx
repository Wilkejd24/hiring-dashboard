"use client";

import { useState, useTransition } from "react";
import { applicationRatings, ratingLabel, type ApplicationRating } from "@/src/hiring/model";
import { setRatingAction, type FormState } from "../../../actions";
import { RatingBadge } from "../../../badges";
import { select } from "@/app/ui/styles";
import { announceSaved, ErrorBox, inputClass, textButton } from "../../../ui";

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
  // Story 9.3 (E09-REQ-08): an optional one-line note, saved with the next rating change and shown on the timeline.
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState("");

  if (!canRate) {
    return (
      <div className="flex flex-wrap items-center gap-2" data-testid="rating-readonly">
        <span className="sr-only">Rating</span>
        {rating ? (
          <>
            <RatingBadge rating={rating} /> <span className="text-sm text-text-muted">· set by the hiring manager</span>
          </>
        ) : (
          <span className="text-sm text-text-muted">No rating</span>
        )}
      </div>
    );
  }

  function save(next: ApplicationRating | null) {
    setError(null);
    startTransition(async () => {
      let result: FormState;
      try {
        result = await setRatingAction(applicationId, next, note);
      } catch {
        setError("Couldn't save. Check your connection and try again.");
        return;
      }
      if (result?.ok) {
        setNote("");
        setNoteOpen(false);
        announceSaved(next ? "Rating set" : "Rating cleared");
      }
      else if (result) setError(result.error.message);
    });
  }

  return (
    <div className="flex flex-col gap-2 max-[759px]:flex-row max-[759px]:flex-wrap max-[759px]:items-center max-[759px]:gap-x-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor="rating-select">
          Rating
        </label>
        <select
          id="rating-select"
          value={rating ?? ""}
          disabled={pending}
          onChange={(e) => save((e.target.value || null) as ApplicationRating | null)}
          className={`${select} min-h-8! w-auto! rounded-full! py-0 pl-3 text-[13px] font-semibold disabled:cursor-wait max-[759px]:min-h-11! max-[759px]:pr-9!`}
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
      {noteOpen ? (
        <div className="max-[759px]:basis-full">
          <label htmlFor="rating-note" className="mb-1 block text-sm font-semibold">
            Note for the next change <span className="font-normal text-text-muted">(optional)</span>
          </label>
          <input
            id="rating-note"
            value={note}
            maxLength={300}
            disabled={pending}
            onChange={(e) => setNote(e.target.value)}
            className={inputClass}
            data-testid="rating-note"
          />
          <p className="mt-1 text-sm text-text-muted">Up to 300 characters. Saved with the rating and shown on the timeline.</p>
        </div>
      ) : (
        // On a phone, Note is in the bottom bar.
        <div className="max-[759px]:hidden">
          <button type="button" className={`${textButton} min-h-11 px-0`} onClick={() => setNoteOpen(true)} data-testid="rating-note-open">
            Add a note
          </button>
        </div>
      )}
      {error ? <ErrorBox>{error}</ErrorBox> : null}
    </div>
  );
}
