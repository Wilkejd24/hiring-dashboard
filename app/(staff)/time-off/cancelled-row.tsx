"use client";

import { LOGO } from "@/components/icons/icons";
import { button } from "@/components/controls/styles";
import type { Cancelled } from "@/data/access/time-off-views";
import { daysWords } from "@/data/time-off/model";
import { useSave } from "@/components/forms/use-save";
import { markCancelSeenAction } from "./actions";
import { Problem } from "./problem";

/** Story 24.4: time off that was cancelled, on the Home of whoever said yes, until they put it away. */
export function CancelledRow({ r, today }: { r: Cancelled; today: string }) {
  const { save, pending, error, clear } = useSave();
  const days = daysWords(r, today);
  return (
    <li className="px-5 py-3.5 max-[759px]:px-4" data-testid="time-off-cancelled">
      <div className="flex gap-3 min-[760px]:items-center">
        <LOGO.home size={20} className="mt-0.5 shrink-0 text-text-muted min-[760px]:mt-0" />
        <div className="flex min-w-0 flex-1 flex-col gap-3 min-[760px]:flex-row min-[760px]:items-center min-[760px]:justify-between">
          <div className="min-w-0">
            <p className="m-0 font-semibold break-words">
              {r.name} cancelled {days}
            </p>
            <p className="m-0 text-sm text-text-muted">Time off</p>
          </div>
          <button type="button" className={`${button({ variant: "secondary" })} shrink-0`} disabled={pending} onClick={() => save(() => markCancelSeenAction(r.id), null)}>
            Got it<span className="sr-only">, {r.name}</span>
          </button>
        </div>
      </div>
      {error ? <Problem error={error} onReload={clear} /> : null}
    </li>
  );
}
