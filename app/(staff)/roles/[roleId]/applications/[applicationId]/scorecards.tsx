"use client";

import { useState, useTransition } from "react";
import type { ScorecardRow, ScorecardView } from "@/data/access/scorecards";
import {
  RATING_LABELS,
  RECOMMENDATIONS,
  recommendationLabel,
  SCORECARD_COMMENT_MAX,
  type RecommendationId,
} from "@/data/hiring/scorecard-text";
import { announceSaved } from "@/components/display/saved-message";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { inputClass, primaryButton, secondaryButton, textButton } from "@/components/controls/styles";
import { useUnsavedGuard, useChanged } from "@/components/unsaved-work/leaving";
import { saveScorecardAction } from "./scorecard-actions";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

/** "2 Yes · 1 Not sure", in the recommendations' own order. */
function tally(cards: ScorecardRow[]) {
  return RECOMMENDATIONS.map((r) => ({ label: r.label, n: cards.filter((c) => c.recommendation === r.id).length }))
    .filter((r) => r.n > 0)
    .map((r) => `${r.n} ${r.label}`)
    .join(" · ");
}

/** Epic 16 story 5: one interview's scorecards, as far as this viewer may see them. */
export function Scorecards({ interviewId, view }: { interviewId: string; view: ScorecardView }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col items-start gap-1 text-sm" data-testid="scorecards">
      <p className="m-0">
        <span className="font-semibold">Scorecards:</span> {view.submitted} of {view.expected} in
        {view.cards.length > 0 ? ` · ${tally(view.cards)}` : ""}
      </p>
      {view.hidden ? <p className="m-0 text-text-muted">Submit yours to see the others.</p> : null}
      {view.cards.length > 0 ? (
        <details className="w-full">
          <summary className="min-h-9 cursor-pointer py-1 font-semibold text-accent max-[759px]:min-h-11">Read scorecards</summary>
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {view.cards.map((c) => (
              <li key={c.userId} className="border-t border-divider pt-2" data-testid="scorecard">
                <p className="m-0 font-semibold">
                  {c.name}: {recommendationLabel(c.recommendation)}
                </p>
                <dl className="m-0 grid grid-cols-[minmax(0,1fr)_auto] gap-x-4">
                  {c.ratings.map((r) => (
                    <div key={r.item} className="contents">
                      <dt className="break-words text-text-muted">{r.item}</dt>
                      <dd className="m-0">{r.rating ? RATING_LABELS[r.rating - 1] : "Not rated"}</dd>
                    </div>
                  ))}
                </dl>
                {c.comment ? <p className="m-0 mt-1 whitespace-pre-wrap break-words">{c.comment}</p> : null}
              </li>
            ))}
          </ul>
          {view.missing.length > 0 ? <p className="m-0 mt-2 text-text-muted">Still to come: {view.missing.join(", ")}</p> : null}
        </details>
      ) : null}
      {view.canFill ? (
        <button type="button" className={secondaryButton} onClick={() => setOpen(true)}>
          {view.mine ? "Change my scorecard" : "Fill in scorecard"}
        </button>
      ) : null}
      <Dialog open={open} onClose={() => setOpen(false)} title="Scorecard" testId="scorecard-dialog">
        {open ? <ScorecardForm interviewId={interviewId} view={view} onClose={() => setOpen(false)} /> : null}
      </Dialog>
    </div>
  );
}

function ScorecardForm({ interviewId, view, onClose }: { interviewId: string; view: ScorecardView; onClose: () => void }) {
  const [recommendation, setRecommendation] = useState<RecommendationId | "">(view.mine?.recommendation ?? "");
  const [ratings, setRatings] = useState<Record<string, string>>(() =>
    Object.fromEntries((view.mine?.ratings ?? []).map((r) => [r.item, r.rating ? String(r.rating) : ""])),
  );
  const [comment, setComment] = useState(view.mine?.comment ?? "");
  const [error, setError] = useState<{ message: string; fields: Record<string, string> } | null>(null);
  const [pending, startTransition] = useTransition();
  useUnsavedGuard(useChanged({ recommendation, ratings, comment: comment.trim() }) && !pending, "Discard your unsaved scorecard?");
  return (
    <form
      className="flex max-h-[calc(100dvh-8rem)] flex-col gap-3 overflow-y-auto pr-1"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        startTransition(async () => {
          const result = await saveScorecardAction(interviewId, {
            recommendation,
            comment,
            ratings: view.items.map((item) => ({ item, rating: ratings[item] ? Number(ratings[item]) : null })),
          }).catch(() => null);
          if (result?.ok) {
            announceSaved("Scorecard saved");
            onClose();
          } else setError({ message: result?.error.message ?? COULD_NOT_SAVE, fields: result?.error.fields ?? {} });
        });
      }}
    >
      {view.items.map((item, n) => (
        <div key={item} className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor={`scorecard-item-${n}`} className="min-w-0 break-words text-sm font-semibold">
            {item}
          </label>
          <select
            id={`scorecard-item-${n}`}
            className={`${inputClass} min-h-11 !w-40`}
            value={ratings[item] ?? ""}
            onChange={(e) => setRatings((current) => ({ ...current, [item]: e.target.value }))}
          >
            <option value="">Not rated</option>
            {RATING_LABELS.map((label, i) => (
              <option key={label} value={i + 1}>
                {label}
              </option>
            ))}
          </select>
        </div>
      ))}
      <fieldset aria-describedby={error?.fields.recommendation ? "scorecard-recommendation-error" : undefined}>
        <legend className="mb-1 text-sm font-semibold">Overall recommendation</legend>
        <div className="flex flex-wrap gap-x-4">
          {RECOMMENDATIONS.map((r) => (
            <label key={r.id} className="flex min-h-9 items-center gap-2 max-[759px]:min-h-11">
              <input type="radio" name="recommendation" checked={recommendation === r.id} onChange={() => setRecommendation(r.id)} />
              {r.label}
            </label>
          ))}
        </div>
        <FieldError id="scorecard-recommendation-error" message={error?.fields.recommendation} />
      </fieldset>
      <div>
        <label htmlFor="scorecard-comment" className="mb-1 block text-sm font-semibold">
          Comments (optional)
        </label>
        <textarea id="scorecard-comment" rows={4} className={inputClass} value={comment} maxLength={SCORECARD_COMMENT_MAX} onChange={(e) => setComment(e.target.value)} />
      </div>
      <p className="m-0 text-[13px] text-text-muted">Only staff see scorecards.</p>
      {error ? <ErrorBox>{error.message}</ErrorBox> : null}
      <div className="flex justify-end gap-2">
        <button type="button" className={textButton} onClick={onClose} disabled={pending}>
          Cancel
        </button>
        <button type="submit" className={primaryButton} disabled={pending || recommendation === ""}>
          {pending ? "Saving…" : "Submit scorecard"}
        </button>
      </div>
    </form>
  );
}
