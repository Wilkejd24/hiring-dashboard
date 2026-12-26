import { ChevronLeft, ChevronRight } from "@/components/icons/icons";
import Link from "@/components/controls/link";
import { iconButton } from "@/components/controls/styles";
import type { Everyone } from "@/data/access/time-off-everyone";
import { ByPerson } from "./by-person";
import { MonthCalendar } from "./month-calendar";

/** Story 24.3: everyone's time off, for the approver. */
export function EveryoneView({ data }: { data: Everyone }) {
  const { today, month, year, off, people } = data;
  const thisYear = Number(today.slice(0, 4));
  const shown = Number(year);
  const step = (n: number, icon: React.ReactNode) => (
    <Link href={`/time-off?month=${month}&year=${n}`} scroll={false} aria-label={`${n}`} className={iconButton({ variant: "ghost" })}>
      {icon}
    </Link>
  );
  return (
    <>
      <MonthCalendar month={month} year={year} off={off} today={today} />
      <section className="flex flex-col gap-2.5" aria-labelledby="time-off-by-person" data-testid="time-off-by-person">
        <div className="flex items-center justify-between gap-3">
          <h2 id="time-off-by-person" className="m-0">
            By person
          </h2>
          <nav aria-label="Year" className="flex items-center gap-1">
            {step(shown - 1, <ChevronLeft size={16} />)}
            <span className="font-semibold tabular-nums">{year}</span>
            {shown <= thisYear ? step(shown + 1, <ChevronRight size={16} />) : <span className="size-9 max-[759px]:size-11" />}
          </nav>
        </div>
        {people.length > 0 ? <ByPerson people={people} today={today} year={year} /> : <p className="m-0 text-base text-text-muted">Nothing here.</p>}
      </section>
    </>
  );
}
