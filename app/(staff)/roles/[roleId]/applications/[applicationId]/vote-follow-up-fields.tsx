"use client";

// The "Also move" and "Also record the hire" boxes of the vote dialog.

import type { VoteOutcome } from "@/data/hiring/vote-model";
import type { startDateRange } from "@/data/hiring/start-date";
import { inputClass } from "@/components/controls/styles";
import type { FollowUp } from "./vote-next-steps";

export function VoteFollowUpFields({
  id,
  correcting,
  outcome,
  follow,
  saving,
  alsoMove,
  setAlsoMove,
  hireOffered,
  alsoHire,
  setAlsoHire,
  hireText,
  setHireReason,
  startRange,
  startDate,
  setStartDate,
}: {
  id: string;
  correcting: boolean;
  outcome: VoteOutcome | "";
  follow: FollowUp;
  saving: boolean;
  alsoMove: boolean;
  setAlsoMove: (value: boolean) => void;
  hireOffered: boolean;
  alsoHire: boolean;
  setAlsoHire: (value: boolean) => void;
  hireText: string;
  setHireReason: (value: string) => void;
  startRange: ReturnType<typeof startDateRange>;
  startDate: string;
  setStartDate: (value: string) => void;
}) {
  return (
    <>
      {!correcting && outcome === "recommended" && follow.stage ? (
        <label className="flex items-center gap-1.5 text-base" data-testid="also-move">
          <input type="checkbox" checked={alsoMove} disabled={saving} onChange={(e) => setAlsoMove(e.target.checked)} />
          Also move to {follow.stage.name}
        </label>
      ) : null}
      {hireOffered ? (
        <div data-testid="also-hire">
          <label className="flex items-center gap-1.5 text-base">
            <input
              type="checkbox"
              checked={alsoHire}
              disabled={saving}
              onChange={(e) => setAlsoHire(e.target.checked)}
            />
            Also record the hire
          </label>
          {alsoHire ? (
            <div className="mt-2">
              <label htmlFor={`${id}-hire-reason`} className="eyebrow block">
                Reason for the hire
              </label>
              <textarea id={`${id}-hire-reason`} rows={2} className={inputClass} value={hireText} disabled={saving} onChange={(e) => setHireReason(e.target.value)} />
              <label htmlFor={`${id}-start-date`} className="eyebrow mt-2 block">
                Start date
              </label>
              <input id={`${id}-start-date`} type="date" min={startRange.min} max={startRange.max} className={`${inputClass} sm:w-56`} value={startDate} disabled={saving} onChange={(e) => setStartDate(e.target.value)} />
            </div>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
