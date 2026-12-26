import { barNames, type Off } from "@/data/time-off/model";
import { WeekBars, WeekSentence } from "./week-bars";

export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** The names of the weekdays over a week's bars. */
export function WeekdayNames() {
  return (
    <div aria-hidden="true" className="grid grid-cols-7 border-b border-divider bg-surface-subtle text-center text-xs font-semibold text-text-muted">
      {WEEKDAYS.map((w) => (
        <span key={w} className="py-1.5">
          {w}
        </span>
      ))}
    </div>
  );
}

/** One week beside a request, to see who else is off. */
export function WeekStrip({ monday, off, today }: { monday: string; off: Off[]; today: string }) {
  return (
    <div className="overflow-hidden rounded-(--radius) border border-border" data-testid="time-off-week">
      <WeekSentence monday={monday} off={off} today={today} />
      <WeekdayNames />
      <WeekBars monday={monday} off={off} today={today} names={barNames(off)} />
    </div>
  );
}
