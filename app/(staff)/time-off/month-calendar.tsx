import { ChevronLeft, ChevronRight } from "@/components/icons/icons";
import Link from "@/components/controls/link";
import { iconButton } from "@/components/controls/styles";
import { barNames, type Off } from "@/data/time-off/model";
import { addMonths, monthTitle, monthWeeks } from "@/data/time-off/month";
import { WeekBars, weekOf, WeekSentence } from "./week-bars";
import { WeekdayNames } from "./week-strip";

/** Story 24.3: a month with a bar for each person off, and what waits drawn with a dashed line. */
export function MonthCalendar({ month, year, off, today }: { month: string; /** Of the list under it, kept while the months go by. */ year: string; off: Off[]; today: string }) {
  const names = barNames(off);
  const step = (n: number, label: string, icon: React.ReactNode) => (
    <Link href={`/time-off?month=${addMonths(month, n)}&year=${year}`} scroll={false} aria-label={label} className={iconButton({ variant: "ghost" })}>
      {icon}
    </Link>
  );
  return (
    <section aria-labelledby="time-off-month" className="overflow-hidden rounded-(--radius-lg) border border-border bg-surface shadow-card" data-testid="time-off-month">
      <div className="flex items-center justify-between gap-3 px-5 py-3 max-[759px]:px-4">
        <h2 id="time-off-month" className="m-0">
          {monthTitle(month, today)}
        </h2>
        <div className="flex gap-1">
          {step(-1, "Month before", <ChevronLeft size={16} />)}
          {step(1, "Month after", <ChevronRight size={16} />)}
        </div>
      </div>
      <div className="border-t border-divider">
        <WeekdayNames />
        {monthWeeks(month).map((monday) => (
          <div key={monday} className="border-b border-divider">
            {weekOf(monday, off).here.length > 0 ? <WeekSentence monday={monday} off={off} today={today} /> : null}
            <WeekBars monday={monday} off={off} today={today} names={names} month={month} full tall />
          </div>
        ))}
      </div>
      <ul className="m-0 flex list-none flex-wrap gap-x-5 gap-y-1 px-5 py-3 text-sm text-text-muted max-[759px]:px-4">
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="size-3.5 rounded-full border border-border bg-warning-bg" />
          More than one off
        </li>
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="h-3.5 w-5 rounded-(--radius) border-2 border-dashed border-text" />
          Asked, no answer yet
        </li>
      </ul>
    </section>
  );
}
