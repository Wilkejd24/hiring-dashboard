"use client";

import { useState, useTransition } from "react";
import { applicationRatings, ratingLabel, type ApplicationRating } from "@/data/hiring/model";
import { setRatingAction } from "../../../rating-actions";
import type { FormState } from "../../../../../../data/access/hiring-action-guard";
import { RatingBadge } from "@/components/candidate/badges";
import { select, inputClass } from "@/components/controls/styles";
import { announceSaved } from "@/components/display/saved-message";
import { ErrorBox } from "@/components/forms/form-messages";
import { useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

const ADD_NOTE = "__note";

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

  useUnsavedGuard(noteOpen && note.trim() !== "" && !pending, "Discard your unsaved rating note?");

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
        setError(COULD_NOT_SAVE);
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
    // `contents`: the dropdown sits on the name's line; the note box and any error take the line under it.
    <div className="contents">
      <div className="flex items-center">
        <label className="sr-only" htmlFor="rating-select">
          Rating
        </label>
        <select
          id="rating-select"
          value={rating ?? ""}
          disabled={pending}
          onChange={(e) => {
            if (e.target.value === ADD_NOTE) setNoteOpen(true);
            else save((e.target.value || null) as ApplicationRating | null);
          }}
          className={`${select} min-h-8! w-44! rounded-full! py-0 pl-3 text-[13px] font-semibold disabled:cursor-wait max-[759px]:min-h-11! pr-9!`}
          data-testid="rating-select"
        >
          <option value="">No rating</option>
          {applicationRatings.map((r) => (
            <option key={r} value={r}>
              {ratingLabel(r)}
            </option>
          ))}
          {noteOpen ? null : <option value={ADD_NOTE}>Add rating note…</option>}
        </select>
      </div>
      {noteOpen ? (
        <div className="order-last basis-full max-w-md">
          <label htmlFor="rating-note" className="mb-1 block text-sm font-semibold">
            Note for the next change <span className="font-normal text-text-muted">(optional)</span>
          </label>
          <input
            id="rating-note"
            value={note}
            autoFocus
            maxLength={300}
            disabled={pending}
            onChange={(e) => setNote(e.target.value)}
            className={inputClass}
            data-testid="rating-note"
          />
          <p className="mt-1 text-sm text-text-muted">Up to 300 characters. Saved with the rating and shown on the timeline.</p>
        </div>
      ) : null}
      {error ? (
        <div className="order-last basis-full">
          <ErrorBox>{error}</ErrorBox>
        </div>
      ) : null}
    </div>
  );
}
