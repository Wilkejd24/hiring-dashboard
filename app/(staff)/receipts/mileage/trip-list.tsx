import Link from "@/app/ui/link";
import { ChevronRight } from "@/app/ui/icons";
import type { TripView } from "@/src/access/receipts-mileage";
import { summarizeTrips } from "@/src/receipts/mileage";
import { formatCents } from "@/src/receipts/money";
import { routeLine, tripStateWords } from "@/src/receipts/trip-model";
import { dayName, miles, monthName, unratedNote } from "./format";

/** Rounded once, on the total: the lines above it need not add up to the cent. */
const total = (trips: TripView[]) => summarizeTrips(trips.map((t) => ({ totalMilesX100: t.totalMiles, rate: t.rate })));

function by(trips: TripView[], length: number): [string, TripView[]][] {
  const groups = new Map<string, TripView[]>();
  for (const t of trips) groups.set(t.date.slice(0, length), [...(groups.get(t.date.slice(0, length)) ?? []), t]);
  return [...groups];
}

function Totals({ trips, testId }: { trips: TripView[]; testId: string }) {
  const sum = total(trips);
  return (
    <p data-testid={testId} className="text-sm font-semibold tabular-nums text-text-muted">
      {miles(sum.totalMilesX100)} · {formatCents(sum.cents)}
    </p>
  );
}

/** The person's trips by year and month, newest first (story 21.3). */
export function TripList({ trips }: { trips: TripView[] }) {
  return (
    <>
      {by(trips, 4).map(([year, ofYear]) => (
        <section key={year} aria-label={`Trips in ${year}`} className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between gap-3">
            <h2>{year}</h2>
            <Totals trips={ofYear} testId="year-total" />
          </div>
          {total(ofYear).unrated > 0 ? <p className="text-[13px] font-semibold text-warning-text">{unratedNote(total(ofYear).unrated)}</p> : null}
          {by(ofYear, 7).map(([month, ofMonth]) => (
            <div key={month} className="rounded-(--radius-lg) border border-border bg-surface shadow-card">
              <div className="flex items-baseline justify-between gap-3 border-b border-divider px-4 py-3">
                <h3>{monthName(`${month}-01`)}</h3>
                <Totals trips={ofMonth} testId="month-total" />
              </div>
              <ul>
                {ofMonth.map((t) => {
                  const where = routeLine(t.from, t.to);
                  return (
                    <li key={t.id} className="border-t border-divider first:border-t-0">
                      <Link href={`/receipts/mileage/${t.id}`} data-testid="trip-row" className="flex min-h-16 items-center gap-3 px-4 py-3 text-text no-underline hover:bg-surface-subtle hover:no-underline">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-base font-semibold">{t.purpose || where || "Trip"}</span>
                          {t.purpose && where ? <span className="block truncate text-[13px] text-text-muted">{where}</span> : null}
                          <span className="block text-[13px] text-text-muted">
                            {dayName(t.date)} · {miles(t.totalMiles)}
                            {t.roundTrip ? " · round trip" : ""} · {tripStateWords[t.state]}
                          </span>
                        </span>
                        <span className="shrink-0 text-base font-semibold tabular-nums">{t.cents === null ? "No rate" : formatCents(Math.round(t.cents))}</span>
                        <ChevronRight size={16} className="shrink-0 text-text-muted" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </section>
      ))}
    </>
  );
}
