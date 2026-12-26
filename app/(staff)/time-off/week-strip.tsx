import { avatarTint } from "@/app/ui/avatar";
import { addDays, longDay } from "@/src/communications/days";
import { daysWords, firstName, listWords, meets, type Off } from "@/src/time-off/model";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const BAR = 24;

/**
 * One week with a bar for each person off, so that two bars over each other are two people off. Asked and not answered
 * is dashed. A screen reader gets the same as one sentence.
 */
export function WeekStrip({ monday, off, today }: { monday: string; off: Off[]; today: string }) {
  const days = WEEKDAYS.map((_, i) => addDays(monday, i));
  const here = off.filter((o) => o.first <= days[6]! && o.last >= monday);
  const lanes: Off[][] = [];
  for (const o of here) {
    const lane = lanes.find((l) => l.every((p) => p.last < o.first || p.first > o.last));
    if (lane) lane.push(o);
    else lanes.push([o]);
  }
  const at = (day: string) => days.indexOf(day);
  return (
    <div className="overflow-hidden rounded-(--radius) border border-border" data-testid="time-off-week">
      <p className="sr-only">
        Week of {longDay(monday)}: {listWords(here.map((o) => `${o.name}, ${o.asked ? "asked for " : ""}${daysWords(o, today)}`))}.
      </p>
      <div aria-hidden="true">
        <div className="grid grid-cols-7 border-b border-divider bg-surface-subtle text-center text-xs font-semibold text-text-muted">
          {WEEKDAYS.map((w) => (
            <span key={w} className="py-1.5">
              {w}
            </span>
          ))}
        </div>
        <div className="relative grid grid-cols-7" style={{ height: lanes.length * (BAR + 4) + 34 }}>
          {days.map((day, i) => {
            const there = here.filter((o) => o.first <= day && o.last >= day);
            const both = there.some((a, n) => there.slice(n + 1).some((b) => meets(a, b)));
            return (
              <span key={day} className={`flex justify-center border-l border-divider pt-1 text-[13px] font-semibold tabular-nums first:border-l-0 ${both ? "bg-warning-bg" : i > 4 ? "bg-surface-subtle" : ""}`}>
                <span className={`flex h-6 min-w-6 items-center justify-center rounded-full px-1 ${day === today ? "bg-accent text-on-accent" : ""}`}>{Number(day.slice(8))}</span>
              </span>
            );
          })}
          {lanes.map((lane, i) =>
            lane.map((o) => {
              const from = Math.max(at(o.first), 0);
              const to = o.last > days[6]! ? 6 : at(o.last);
              const tint = avatarTint(o.who);
              return (
                <span
                  key={o.id}
                  className={`absolute flex items-center overflow-hidden px-1.5 text-xs font-semibold whitespace-nowrap ${o.asked ? "border-2 border-dashed border-text bg-surface text-text" : ""} ${o.first >= monday ? "rounded-l-(--radius)" : ""} ${o.last <= days[6]! ? "rounded-r-(--radius)" : ""}`}
                  style={{
                    top: 30 + i * (BAR + 4),
                    height: BAR,
                    left: `calc(${(from / 7) * 100}% + 3px)`,
                    width: `calc(${((to - from + 1) / 7) * 100}% - 6px)`,
                    ...(o.asked ? {} : { background: tint.bg, color: tint.fg, boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${tint.fg} 35%, transparent)` }),
                  }}
                >
                  {firstName(o.name)}
                </span>
              );
            }),
          )}
        </div>
      </div>
    </div>
  );
}
