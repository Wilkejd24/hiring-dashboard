import { Avatar } from "@/components/display/avatar";
import { Chip } from "@/components/display/chip";
import { Calendar, Check, ChevronRight } from "@/components/icons/icons";
import Link from "@/components/controls/link";
import type { TimeOffHome } from "@/data/access/time-off-views";
import { longDay } from "@/data/communications/days";
import { daysWords } from "@/data/time-off/model";
import type { Coming, ThisWeek, WhosOff } from "@/data/time-off/whos-off";
import { AskButton } from "./ask-button";
import { StateChip } from "./state-chip";

const NOBODY: WhosOff = { week: [], coming: [], next: null, selfOff: false };

/**
 * Who's off on Home (stories 24.1 and 24.3): asking, one's own that waits or comes up in four weeks, then this week and
 * what is coming. `data` null: there is nothing to show.
 */
export function WhosOffSection({ today, data, decides }: { today: string; data: TimeOffHome | null; /** The approver. */ decides: boolean }) {
  const { week, coming, next, selfOff } = data?.off ?? NOBODY;
  return (
    <section className="flex flex-col gap-2.5" aria-labelledby="home-time-off" data-testid="home-time-off">
      <div className="flex items-center justify-between gap-3">
        <h2 id="home-time-off" className="m-0">
          Who’s off
        </h2>
        <AskButton today={today} own={decides} label={decides ? "Add my time off" : "Ask for time off"} plus />
      </div>
      <div className="divide-y divide-divider overflow-hidden rounded-(--radius-lg) border border-border bg-surface shadow-card">
        {data?.mine.map((r) => (
          <div key={r.id} className="flex items-center gap-3 bg-surface-subtle px-5 py-3 max-[759px]:px-4" data-testid="home-own-time-off">
            <Calendar size={20} className="shrink-0 text-text-muted" />
            <div className="min-w-0 flex-1">
              <p className="m-0 font-semibold break-words">
                {r.state === "asked" ? "You asked for" : "You’re off"} {daysWords(r, today)}
              </p>
              {r.line ? <p className="m-0 text-sm text-text-muted">{r.line}</p> : null}
            </div>
            <StateChip state={r.state} />
          </div>
        ))}
        {week.length === 0 ? (
          <div className="flex items-center gap-3 px-5 py-4 max-[759px]:px-4" data-testid="nobody-off">
            <Check size={20} className="shrink-0 text-text-muted" />
            <div className="min-w-0">
              <p className="m-0 font-semibold">{selfOff ? "Everyone else is in this week" : "Everyone is in this week"}</p>
              {next ? (
                <p className="m-0 text-sm break-words text-text-muted">
                  Next: {next.name}, from {longDay(next.from)}
                </p>
              ) : null}
            </div>
          </div>
        ) : (
          <div className="grid min-[760px]:grid-cols-2 min-[760px]:divide-x min-[760px]:divide-divider max-[759px]:divide-y max-[759px]:divide-divider">
            <People title="This week" rows={week} />
            {coming.length > 0 ? <People title="Coming up" rows={coming} /> : null}
          </div>
        )}
        <Link href="/time-off" className="flex min-h-11 items-center justify-between px-5 text-sm font-semibold text-accent no-underline hover:bg-surface-subtle hover:no-underline max-[759px]:px-4">
          {decides ? "All time off" : "My time off"}
          <ChevronRight size={16} className="text-text-faint" />
        </Link>
      </div>
    </section>
  );
}

function People({ title, rows }: { title: string; rows: (ThisWeek | Coming)[] }) {
  return (
    <div className="px-5 py-3 max-[759px]:px-4">
      <h3 className="m-0 text-sm font-semibold text-text-muted">{title}</h3>
      <ul className="m-0 list-none p-0">
        {rows.map((r) => (
          <li key={r.id} className="flex items-center gap-3 py-2" data-testid="whos-off-row">
            <Avatar name={r.name} id={r.who} />
            <div className="min-w-0 flex-1">
              <p className="m-0 font-semibold break-words">{r.name}</p>
              <p className="m-0 text-sm text-text-muted">{r.line}</p>
            </div>
            {"today" in r && r.today ? <Chip variant="neutral">Off today</Chip> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
