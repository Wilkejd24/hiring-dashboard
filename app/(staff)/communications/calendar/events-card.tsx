"use client";

import { useState } from "react";
import { TriangleAlert } from "@/components/icons/icons";
import Link from "@/components/controls/link";
import { button } from "@/components/controls/styles";
import type { CalendarView, EventLine } from "@/data/access/communications-calendar";
import { longDay } from "@/data/communications/days";
import { ErrorBox } from "@/components/forms/form-messages";
import { skipEventAction } from "../actions";
import { useSave } from "@/components/forms/use-save";

const FIRST = 5;
const row = "flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-divider px-4 py-3";
const textButton = "inline-flex min-h-11 cursor-pointer items-center border-0 bg-transparent p-0 text-sm font-semibold text-accent";

/** Story 22.9: the events in Planning Center nobody has planned yet. Only for whoever handles requests. */
export function EventsCard({ events }: { events: NonNullable<CalendarView["events"]> }) {
  const [all, setAll] = useState(false);
  const [left, setLeft] = useState(false);
  const { save, pending, error } = useSave();
  const { connection, mayConnect, readAt, unplanned, routine, skipped } = events;

  if (connection === "none" && !mayConnect) return null;
  if (connection !== "on")
    return (
      <p className={`m-0 rounded-(--radius-lg) px-4 py-3 text-sm ${connection === "refused" ? "bg-warning-bg text-warning-text" : "border border-border bg-surface text-text-muted"}`} data-testid="events-connect">
        {connection === "refused" ? `Planning Center stopped accepting our key. Its events were last read ${readAt}. ` : "Events in Planning Center can show here too. "}
        {mayConnect ? (
          <Link href="/settings/communications/planning-center" className={`font-semibold ${connection === "refused" ? "text-warning-text" : "text-accent"}`}>
            {connection === "refused" ? "Connect it again" : "Connect Planning Center"}
          </Link>
        ) : (
          "An admin can connect it again."
        )}
      </p>
    );

  const count = unplanned.length;
  const plan = (e: EventLine, variant: "primary" | "secondary") => (
    <Link href={`/communications/requests/new?event=${encodeURIComponent(e.id)}`} className={`${button({ variant })} min-h-11`}>
      Plan it<span className="sr-only">: {e.name}</span>
    </Link>
  );
  const skip = (e: EventLine, on: boolean) => (
    <button type="button" className={`${button({ variant: "secondary" })} min-h-11`} disabled={pending} onClick={() => save(() => skipEventAction(e.id, on), on ? "Taken off the list" : "Put back on the list")}>
      {on ? "Doesn’t need it" : "Put back"}
      <span className="sr-only">: {e.name}</span>
    </button>
  );
  const line = (e: EventLine, buttons: React.ReactNode) => (
    <li key={e.id} className={row} data-testid="event-row">
      <span className="min-w-0">
        <span className="block font-semibold">{e.name}</span>
        <span className="block text-sm text-text-muted">{longDay(e.day)}</span>
      </span>
      <span className="flex flex-wrap gap-2">{buttons}</span>
    </li>
  );

  return (
    <section aria-label="Events with no plan yet" className={`overflow-hidden rounded-(--radius-lg) border bg-surface shadow-card ${count > 0 ? "border-warning-text/30" : "border-border"}`} data-testid="events-card">
      {count > 0 ? (
        <h2 className="m-0 flex items-center gap-2.5 bg-warning-bg px-4 py-3 text-base text-warning-text">
          <TriangleAlert size={18} className="shrink-0" />
          {count === 1 ? "1 event has no plan yet" : `${count} events have no plan yet`}
        </h2>
      ) : (
        <p className="m-0 px-4 py-3 text-sm font-semibold">Every event in the next 12 weeks has a plan.</p>
      )}
      {error ? <ErrorBox>{error.message}</ErrorBox> : null}
      <ul className="m-0 list-none p-0">
        {(all ? unplanned : unplanned.slice(0, FIRST)).map((e) =>
          line(
            e,
            <>
              {plan(e, "primary")}
              {skip(e, true)}
            </>,
          ),
        )}
      </ul>
      {count > FIRST ? (
        <div className={row}>
          <button type="button" className={textButton} onClick={() => setAll(!all)}>
            {all ? "Show fewer" : `Show all ${count}`}
          </button>
        </div>
      ) : null}
      {routine.length + skipped.length > 0 ? (
        <div className={`${row} text-sm text-text-muted`}>
          Weekly groups, room use and time off are left out.
          <button type="button" className={textButton} aria-expanded={left} onClick={() => setLeft(!left)}>
            {left ? "Hide them" : "Show them"}
          </button>
        </div>
      ) : null}
      <p className="m-0 border-t border-divider px-4 py-2 text-[13px] text-text-muted">Events from Planning Center, last read {readAt}.</p>
      {left ? (
        <ul className="m-0 list-none bg-surface-subtle p-0" data-testid="left-out">
          {skipped.map((e) => line(e, skip(e, false)))}
          {routine.map((e) => line(e, plan(e, "secondary")))}
        </ul>
      ) : null}
    </section>
  );
}
