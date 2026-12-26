"use client";

// One body's vote on the Committee card: the current vote, its note and the earlier entries.

import { voteBodyLabel, voteOutcomeLabel, type VoteBody } from "@/data/hiring/vote-model";
import { formatChurchDate, formatDay } from "@/components/formatting/format";
import { secondaryButton } from "@/components/controls/styles";
import type { VoteItem } from "./vote-next-steps";

export function VoteRow({
  body,
  current,
  earlier,
  onVote,
  hint,
}: {
  body: VoteBody;
  current: VoteItem | null;
  earlier: VoteItem[];
  onVote: (() => void) | null;
  hint: string | null;
}) {
  return (
    <li className="border-t border-divider py-2.5 first:border-t-0" data-testid={`vote-${body}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-base">
          <b>{voteBodyLabel(body)} vote</b>{" "}
          {current ? (
            <span data-testid={`vote-${body}-current`}>
              {voteOutcomeLabel(current.outcome)} · {formatChurchDate(current.decidedOn)}
            </span>
          ) : (
            <span className="text-text-muted" data-testid={`vote-${body}-none`}>
              No vote yet
            </span>
          )}
        </span>
        {onVote ? (
          <button type="button" className={secondaryButton} onClick={onVote}>
            {current ? "Correct…" : "Record…"}
          </button>
        ) : null}
      </div>
      {!current && hint ? <p className="mt-0.5 text-sm text-text-muted">{hint}</p> : null}
      {current ? (
        <p className="mt-0.5 text-xs font-semibold text-text-muted">
          Recorded by {current.recordedByName} {formatDay(current.recordedAt)}
          {current.correctionReason ? " · correction" : ""}
          {current.enteredAfterHire ? <span data-testid={`vote-${body}-after-hire`}> · entered after the hire</span> : null}
        </p>
      ) : null}
      {current?.note ? (
        <q className="mt-1 block whitespace-pre-wrap break-words border-l-2 border-divider pl-2 text-sm text-text-muted" data-testid={`vote-${body}-note`}>
          {current.note}
        </q>
      ) : null}
      {current?.correctionReason ? (
        <p className="mt-1 text-sm" data-testid={`vote-${body}-reason`}>
          <span className="eyebrow">Reason for correction</span>{" "}
          <q className="whitespace-pre-wrap break-words">{current.correctionReason}</q>
        </p>
      ) : null}
      {earlier.length > 0 ? (
        <details className="mt-1 text-sm">
          <summary className="cursor-pointer text-[13px] font-semibold text-charcoal">Earlier entries ({earlier.length})</summary>
          <ul className="mt-1">
            {earlier.map((v) => (
              <li key={v.id} className="py-1 text-text-muted" data-testid={`vote-${body}-earlier`}>
                {voteOutcomeLabel(v.outcome)} · {formatChurchDate(v.decidedOn)} · recorded by {v.recordedByName} {formatDay(v.recordedAt)}
                {v.enteredAfterHire ? " · entered after the hire" : ""}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </li>
  );
}
