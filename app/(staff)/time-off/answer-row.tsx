"use client";

import { LOGO } from "@/components/icons/icons";
import { button } from "@/components/controls/styles";
import type { MyTimeOff } from "@/data/access/time-off-views";
import { daysWords } from "@/data/time-off/model";
import { useSave } from "@/components/forms/use-save";
import { markTimeOffSeenAction } from "./actions";
import { AskButton } from "./ask-button";
import { Problem } from "./problem";

/** Story 24.2: the answer, on the person's own Home until they put it away. */
export function AnswerRow({ r, today }: { r: MyTimeOff; today: string }) {
  const { save, pending, error, clear } = useSave();
  const seen = () => save(() => markTimeOffSeenAction(r.id, r.stamp), null);
  const days = daysWords(r, today);
  const no = r.state === "no";
  const title = r.added ? `${r.by} added ${days} for you` : `${no ? "No" : "Yes"} to ${days}`;
  // After a no to other days the old ones stand, so there is nothing else to ask for.
  const still = no && r.instead ? `You still have ${daysWords(r.instead, today)} off.` : "";
  return (
    <li className="px-5 py-3.5 max-[759px]:px-4" data-testid="time-off-answer">
      <div className="flex gap-3 min-[760px]:items-center">
        <LOGO.home size={20} className="mt-0.5 shrink-0 text-text-muted min-[760px]:mt-0" />
        <div className="flex min-w-0 flex-1 flex-col gap-3 min-[760px]:flex-row min-[760px]:items-center min-[760px]:justify-between">
          <div className="min-w-0">
            <p className="m-0 font-semibold break-words">
              {title}
            </p>
            <p className="m-0 text-sm break-words whitespace-pre-line text-text-muted">{no ? `${r.by}: “${r.reason}”` : r.added ? "Time off" : `From ${r.by} · Time off`}</p>
            {still ? <p className="m-0 text-sm text-text-muted">{still}</p> : null}
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            {/* Put away once other days are asked for; a look at the month leaves it. */}
            {no && !r.instead ? <AskButton today={today} label="Ask for other days" onSent={seen} /> : null}
            <button type="button" className={button({ variant: no && !r.instead ? "ghost" : "secondary" })} disabled={pending} onClick={seen}>
              Got it<span className="sr-only">, {days}</span>
            </button>
          </div>
        </div>
      </div>
      {error ? <Problem error={error} onReload={clear} /> : null}
    </li>
  );
}
