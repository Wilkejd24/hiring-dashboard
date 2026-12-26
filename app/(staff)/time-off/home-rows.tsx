import { Chip } from "@/app/ui/chip";
import { Calendar, ChevronRight } from "@/app/ui/icons";
import Link from "@/app/ui/link";
import type { MyTimeOff, TimeOffHome } from "@/src/access/time-off-views";
import { daysWords } from "@/src/time-off/model";
import { AnswerRow } from "./answer-row";
import { AskButton } from "./ask-button";
import { RequestRow } from "./request-row";

/** Epic 24: what waits for this person, then their own answers, as rows of "Needs you today". */
export const timeOffRows = ({ toAnswer, news, today }: TimeOffHome): React.ReactElement[] => [
  ...toAnswer.map((r) => <RequestRow key={r.id} r={r} today={today} />),
  ...news.map((r) => <AnswerRow key={r.id} r={r} today={today} />),
];

export function StateChip({ state }: { state: MyTimeOff["state"] }) {
  return state === "asked" ? <Chip variant="warning">Waiting</Chip> : state === "yes" ? <Chip variant="success">Yes</Chip> : <Chip variant="neutral">No</Chip>;
}

/** Time off on Home: asking, one's own that waits or comes up in four weeks, and the way to the rest of one's own. */
export function TimeOffSection({ today, mine }: { today: string; mine: MyTimeOff[] }) {
  return (
    <section className="flex flex-col gap-2.5" aria-labelledby="home-time-off" data-testid="home-time-off">
      <div className="flex items-center justify-between gap-3">
        <h2 id="home-time-off" className="m-0">
          Time off
        </h2>
        <AskButton today={today} label="Ask for time off" plus />
      </div>
      <div className="divide-y divide-divider overflow-hidden rounded-(--radius-lg) border border-border bg-surface shadow-card">
        {mine.map((r) => (
          <div key={r.id} className="flex items-center gap-3 px-5 py-3 max-[759px]:px-4" data-testid="home-own-time-off">
            <Calendar size={20} className="shrink-0 text-text-muted" />
            <div className="min-w-0 flex-1">
              <p className="m-0 font-semibold break-words">
                {r.state === "asked" ? "You asked for" : "You’re off"} {daysWords(r, today)}
              </p>
              <p className="m-0 text-sm text-text-muted">{r.line}</p>
            </div>
            <StateChip state={r.state} />
          </div>
        ))}
        <Link href="/time-off" className="flex min-h-11 items-center justify-between px-5 text-sm font-semibold text-accent no-underline hover:bg-surface-subtle hover:no-underline max-[759px]:px-4">
          My time off
          <ChevronRight size={16} className="text-text-faint" />
        </Link>
      </div>
    </section>
  );
}
