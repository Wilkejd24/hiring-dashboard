"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Card } from "@/components/display/card";
import Link from "@/components/controls/link";
import { button, input, select } from "@/components/controls/styles";
import type { TripView } from "@/data/access/receipts-mileage";
import type { ActionResult } from "@/data/core/result";
import { needsWords } from "@/data/receipts/hand-in-model";
import { summarizeTrips } from "@/data/receipts/mileage";
import { shownState } from "@/data/receipts/model";
import { formatCents } from "@/data/receipts/money";
import { inRange, periodHolding, rangeWords, tripPeriodWords, tripPeriods, tripRange, type DayRange, type TripPeriod } from "@/data/receipts/periods";
import { routeLine, tripStateWords } from "@/data/receipts/trip-model";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox } from "@/components/forms/form-messages";
import { announceSaved } from "@/components/display/saved-message";
import { SwipeRow } from "../swipe-row";
import { dayWords } from "@/components/receipts/words";
import { Bar } from "../bar";
import { deleteTripAction, repeatTripAction } from "./actions";
import { miles, tripCount, unratedNote } from "../mileage-format";
import { MakeReport, type ReportSetup } from "./make-report";
import { withPressId } from "./press-id";

/**
 * The old app's Mileage screen (stories 21.3 and 21.2's look): the period and its total on a card, then its trips,
 * each with a date tile, swiped to repeat, change or delete.
 */

const big = (variant: "primary" | "secondary" | "danger") => `${button({ variant })} min-h-12 w-full text-base`;
const month = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short" });
const shortMiles = (x100: number) => (x100 / 100).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 2 });

function DateTile({ date, today }: { date: string; today: string }) {
  const year = date.slice(0, 4) === today.slice(0, 4) ? "" : ` ’${date.slice(2, 4)}`;
  return (
    <span className="w-14 shrink-0 rounded-(--radius) bg-surface-sunken py-1.5 text-center leading-tight">
      <span className="block text-xs font-semibold uppercase tracking-wide text-text-muted">
        {month.format(new Date(`${date}T00:00:00Z`))}
        {year}
      </span>
      <span className="block text-2xl font-bold tabular-nums">{Number(date.slice(8, 10))}</span>
    </span>
  );
}

export function TripList({ trips, today, financeInUse, report = null, below, children }: { trips: TripView[]; today: string; financeInUse: boolean; report?: ReportSetup | null; below: React.ReactNode; children?: React.ReactNode }) {
  const router = useRouter();
  const toHandIn = trips.filter((t) => t.state === "to_hand_in");
  const monthNow = { period: "this_month" as TripPeriod, custom: tripRange("this_month", today, { from: "", to: "" }) };
  // Coming to make the report: on the period that holds what is to hand in.
  const [start] = useState(() => (report?.open && toHandIn.length ? periodHolding(toHandIn.map((t) => t.date), today, monthNow) : monthNow));
  const [period, setPeriod] = useState<TripPeriod>(start.period);
  const [custom, setCustom] = useState<DayRange>(start.custom);
  const [reporting, setReporting] = useState(report?.open === true && trips.length > 0);
  const [draft, setDraft] = useState<DayRange | null>(null);
  const [deleting, setDeleting] = useState<TripView | null>(null);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  const range = tripRange(period, today, custom);
  const shown = trips.filter((t) => inRange(t.date, range));
  // Rounded once, on the total: the lines below it need not add up to the cent.
  const sum = summarizeTrips(shown.map((t) => ({ totalMilesX100: t.totalMiles, rate: t.rate })));
  const words = rangeWords(range, today, shown.map((t) => t.date));
  const badRange = draft !== null && (!draft.from || !draft.to || draft.to < draft.from);

  function act(run: () => Promise<ActionResult<unknown>>, done: string, after?: () => void) {
    setError("");
    startTransition(async () => {
      const result = await run().catch(() => null);
      if (!result) return setError("Couldn’t save. Check your connection and try again.");
      if (!result.ok) return setError(result.error.message);
      announceSaved(done);
      after?.();
      router.refresh();
    });
  }

  const logFirst = (
    <Link href="/receipts/mileage/new" className={`${big("primary")} mt-3`}>
      Log a trip
    </Link>
  );

  return (
    <>
      <Card data-testid="mileage-total">
        <div className="w-44">
          <select
            aria-label="Period"
            className={select}
            value={period}
            onChange={(e) => (e.target.value === "custom" ? setDraft(custom) : setPeriod(e.target.value as TripPeriod))}
          >
            {tripPeriods.map((p) => (
              <option key={p} value={p}>
                {tripPeriodWords[p]}
              </option>
            ))}
          </select>
        </div>
        <p className="mt-3 text-4xl font-bold ui-amount" data-testid="period-total">
          {formatCents(sum.cents)}
        </p>
        <p className="text-[15px] text-text-muted">
          {shortMiles(sum.totalMilesX100)} miles · {tripCount(sum.trips)}
          {words ? ` · ${words}` : ""}
        </p>
        {period === "custom" ? (
          <button type="button" className="min-h-11 text-sm font-semibold text-accent" onClick={() => setDraft(custom)}>
            Change dates
          </button>
        ) : null}
        {sum.unrated > 0 ? <p className="mt-2 text-[13px] font-semibold text-warning-text">{unratedNote(sum.unrated)}</p> : null}
        {report && shown.length > 0 ? (
          <button type="button" className={`${big("secondary")} mt-3`} onClick={() => setReporting(true)}>
            Make report
          </button>
        ) : null}
      </Card>

      {report ? <MakeReport setup={report} trips={shown} range={range} words={words || rangeWords(range, today)} open={reporting && shown.length > 0} onClose={() => setReporting(false)} /> : null}

      {error && !deleting ? <ErrorBox>{error}</ErrorBox> : null}
      {children}

      {shown.length === 0 ? (
        <Card>
          <div className="text-center">
            <p className="text-base text-text-muted">{trips.length === 0 ? "Log your first trip. It’ll show up here." : "No trips in this period."}</p>
            {logFirst}
          </div>
        </Card>
      ) : (
        <section aria-labelledby="trips-heading" className="flex flex-col gap-2">
          <h2 id="trips-heading">Trips</h2>
          <Card className="overflow-hidden" bodyClassName="p-0">
            <ul className="divide-y divide-divider">
              {shown.map((t) => {
                const where = routeLine(t.from, t.to);
                const open = t.state === "to_hand_in";
                const meta = [where ? t.purpose : "", t.roundTrip ? "round trip" : ""].filter(Boolean).join(" · ");
                // On its own line, so that a narrow phone never cuts it off.
                const shownAs = shownState(t.state, financeInUse);
                const state = open ? "" : [tripStateWords[shownAs], t.handedInDay ? (shownAs === "handed_in" ? dayWords(t.handedInDay) : `handed in ${dayWords(t.handedInDay)}`) : ""].filter(Boolean).join(" · ");
                return (
                  <li key={t.id} data-testid="trip-row">
                    <SwipeRow
                      left={[{ label: "Repeat today", tone: "accent", onAct: () => act(() => withPressId(`repeat ${t.id}`, (pressId) => repeatTripAction(t.id, pressId)), "Trip added for today") }]}
                      right={
                        open || !financeInUse
                          ? [
                              { label: "Edit", tone: "soft", onAct: () => router.push(`/receipts/mileage/${t.id}`) },
                              { label: "Delete", tone: "danger", onAct: () => setDeleting(t) },
                            ]
                          : []
                      }
                    >
                      <Link href={`/receipts/mileage/${t.id}`} className="flex min-h-16 items-center gap-3 px-4 py-3 text-text no-underline hover:bg-surface-subtle hover:no-underline">
                        <DateTile date={t.date} today={today} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-base font-semibold">{where || t.purpose || "Trip"}</span>
                          {meta ? <span className="block truncate text-[13px] text-text-muted">{meta}</span> : null}
                          {state ? <span className="block text-[13px] text-text-muted">{state}</span> : null}
                          {t.sentBackNote ? <span className="block text-[13px] font-semibold text-warning-text">Sent back: {t.sentBackNote}</span> : null}
                        </span>
                        <span className="shrink-0 text-right">
                          <span className="block text-base font-semibold tabular-nums">{shortMiles(t.totalMiles)} mi</span>
                          <span className="block text-[13px] tabular-nums text-text-muted">{t.cents === null ? "No rate" : formatCents(Math.round(t.cents))}</span>
                        </span>
                      </Link>
                    </SwipeRow>
                  </li>
                );
              })}
            </ul>
          </Card>
        </section>
      )}

      {/* The bar comes last: the room it keeps free is under everything else. */}
      {below}
      {report && toHandIn.length > 0 ? (
        <Bar words={`${tripCount(toHandIn.length)} to hand in · ${formatCents(summarizeTrips(toHandIn.map((t) => ({ totalMilesX100: t.totalMiles, rate: t.rate }))).cents)}`} needs={needsWords({ check: 0, account: 0, rate: toHandIn.filter((t) => t.rate === null).length })}>
          <button
            type="button"
            className={`${button({ variant: "primary" })} min-h-12 shrink-0 px-5 text-base`}
            onClick={() => {
              const next = periodHolding(toHandIn.map((t) => t.date), today, { period, custom });
              setPeriod(next.period);
              setCustom(next.custom);
              setReporting(true);
            }}
          >
            Make report
          </button>
        </Bar>
      ) : null}

      <Dialog open={draft !== null} onClose={() => setDraft(null)} title="Custom dates" testId="custom-dates">
        {draft ? (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-3">
              {(["from", "to"] as const).map((end) => (
                <label key={end} className="flex min-w-0 flex-col gap-1.5 text-sm font-semibold">
                  {end === "from" ? "From" : "To"}
                  <input type="date" className={`${input} min-h-12`} value={draft[end]} onChange={(e) => setDraft({ ...draft, [end]: e.target.value })} />
                </label>
              ))}
            </div>
            {draft.from && draft.to && draft.to < draft.from ? <ErrorBox>The end date is before the start date.</ErrorBox> : null}
            <button
              type="button"
              className={big("primary")}
              disabled={badRange}
              onClick={() => {
                setCustom(draft);
                setPeriod("custom");
                setDraft(null);
              }}
            >
              Show trips
            </button>
            <button type="button" className={big("secondary")} onClick={() => setDraft(null)}>
              Close
            </button>
          </div>
        ) : null}
      </Dialog>

      <Dialog open={deleting !== null} onClose={() => setDeleting(null)} title="Delete this trip?" testId="delete-trip">
        {deleting ? (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-text-muted">
              {routeLine(deleting.from, deleting.to) || deleting.purpose || "Trip"} · {miles(deleting.totalMiles)}
            </p>
            {deleting.state === "to_hand_in" ? null : <p className="text-sm text-text-muted">It also leaves what you handed in. A PDF already made or emailed doesn’t change.</p>}
            {error ? <ErrorBox>{error}</ErrorBox> : null}
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className={big("danger")} disabled={pending} onClick={() => act(() => deleteTripAction(deleting.id), "Deleted", () => setDeleting(null))}>
                Delete
              </button>
              <button type="button" className={big("secondary")} disabled={pending} onClick={() => setDeleting(null)}>
                Keep
              </button>
            </div>
          </div>
        ) : null}
      </Dialog>
    </>
  );
}
