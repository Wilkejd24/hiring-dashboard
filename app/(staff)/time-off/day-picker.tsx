"use client";

import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "@/components/icons/icons";
import { iconButton } from "@/components/controls/styles";
import { addDays, longDayYear, weekdayOf } from "@/data/communications/days";
import { AHEAD_MAX, listWords, type Days, type Off } from "@/data/time-off/model";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const monthName = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", year: "numeric" });
const STEPS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

const addMonths = (month: string, n: number) => {
  const at = new Date(`${month}-01T00:00:00Z`);
  at.setUTCMonth(at.getUTCMonth() + n);
  return at.toISOString().slice(0, 7);
};

/**
 * A month to press days in. One press is one day; a second on another day makes it a stretch; the next starts over. A
 * day when someone else is off has a dot. One day is in the tab order, and the arrows go from day to day.
 */
export function DayPicker({ today, days, others, onPick, earliest = today }: { today: string; days: Days | null; others: Off[]; onPick: (days: Days) => void; /** The first day that can be pressed. */ earliest?: string }) {
  const [month, setMonth] = useState((days?.first ?? today).slice(0, 7));
  const [stretch, setStretch] = useState(false);
  const grid = useRef<HTMLDivElement>(null);
  const end = addDays(today, AHEAD_MAX);
  // A request being changed may have begun already: its own first day can stay.
  const start = days && days.first < earliest ? days.first : earliest;
  const first = `${month}-01`;
  const length = Number(addDays(`${addMonths(month, 1)}-01`, -1).slice(8));
  const inMonth = Array.from({ length }, (_, i) => addDays(first, i));
  const open = (day: string) => day >= start && day <= end;
  const stop = days && days.first.startsWith(month) ? days.first : inMonth.find(open);

  function pick(day: string) {
    if (stretch && days && day !== days.first) {
      setStretch(false);
      return onPick(day > days.first ? { first: days.first, last: day, part: "all" } : { first: day, last: days.first, part: "all" });
    }
    setStretch(true);
    onPick({ first: day, last: day, part: days && days.first === day && days.last === day ? days.part : "all" });
  }

  function go(day: string) {
    if (!open(day)) return;
    if (!day.startsWith(month)) setMonth(day.slice(0, 7));
    requestAnimationFrame(() => grid.current?.querySelector<HTMLElement>(`[data-day="${day}"]`)?.focus());
  }

  return (
    <div data-testid="day-picker">
      <div className="flex items-center justify-between">
        <button type="button" aria-label="Month before" className={iconButton({ variant: "ghost" })} disabled={month <= start.slice(0, 7)} onClick={() => setMonth(addMonths(month, -1))}>
          <ChevronLeft size={18} />
        </button>
        <span className="font-semibold" aria-live="polite">
          {monthName.format(new Date(`${first}T00:00:00Z`))}
        </span>
        <button type="button" aria-label="Month after" className={iconButton({ variant: "ghost" })} disabled={month >= end.slice(0, 7)} onClick={() => setMonth(addMonths(month, 1))}>
          <ChevronRight size={18} />
        </button>
      </div>
      <div aria-hidden="true" className="grid grid-cols-7 text-center text-xs font-semibold text-text-muted">
        {WEEKDAYS.map((w) => (
          <span key={w} className="pb-1">
            {w}
          </span>
        ))}
      </div>
      <div
        ref={grid}
        role="group"
        aria-label="Days"
        className="grid grid-cols-7"
        onKeyDown={(e) => {
          const day = (e.target as HTMLElement).dataset.day;
          if (!day || !(e.key in STEPS)) return;
          e.preventDefault();
          go(addDays(day, STEPS[e.key]!));
        }}
      >
        {inMonth.map((day, i) => {
          const chosen = !!days && day >= days.first && day <= days.last;
          const edge = !!days && (day === days.first || day === days.last);
          const off = [...new Set(others.filter((o) => o.first <= day && o.last >= day).map((o) => o.name))];
          const band = chosen && days!.first !== days!.last;
          return (
            <span
              key={day}
              className={`flex justify-center ${band ? `bg-surface-sunken ${day === days!.first ? "rounded-l-full" : ""} ${day === days!.last ? "rounded-r-full" : ""}` : ""}`}
              style={i === 0 ? { gridColumnStart: ((weekdayOf(day) + 6) % 7) + 1 } : undefined}
            >
              <button
                type="button"
                data-day={day}
                disabled={!open(day)}
                tabIndex={day === stop ? 0 : -1}
                aria-pressed={chosen}
                aria-label={`${longDayYear(day)}${off.length ? `, ${listWords(off)} off` : ""}`}
                onClick={() => pick(day)}
                className={`relative flex size-11 items-center justify-center rounded-full text-[15px] tabular-nums ${edge ? "bg-accent font-bold text-on-accent" : open(day) ? "font-semibold hover:bg-surface-sunken" : "text-text-muted"}`}
              >
                {Number(day.slice(8))}
                {off.length ? <span className={`absolute bottom-1.5 size-1.5 rounded-full ${edge ? "bg-on-accent" : "bg-brand"}`} /> : null}
              </button>
            </span>
          );
        })}
      </div>
    </div>
  );
}
