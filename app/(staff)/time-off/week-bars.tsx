import { avatarTint } from "@/components/display/avatar";
import { addDays, longDay, monthDay } from "@/data/communications/days";
import { daysWords, listWords, meets, type Off } from "@/data/time-off/model";

const BAR = 24;

/** The seven days of a week that starts on `monday`, and who is off in them. */
export function weekOf(monday: string, off: Off[]) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const here = off.filter((o) => o.first <= days[6]! && o.last >= monday);
  const shared = days.filter((day) => {
    const there = here.filter((o) => o.first <= day && o.last >= day);
    return there.some((a, n) => there.slice(n + 1).some((b) => meets(a, b)));
  });
  return { days, here, shared };
}

/** A week as one sentence, for a screen reader: the bars and the shaded days are drawn for the eye. */
export function WeekSentence({ monday, off, today }: { monday: string; off: Off[]; today: string }) {
  const { here, shared } = weekOf(monday, off);
  return (
    <p className="sr-only">
      Week of {longDay(monday)}: {listWords(here.map((o) => `${o.name}, ${o.asked ? "asked for " : ""}${daysWords(o, today)}`))}.
      {shared.length > 0 ? ` More than one off: ${listWords(shared.map(monthDay))}.` : ""}
    </p>
  );
}

/**
 * The days of one week with a bar for each person off, so that two bars over each other are two people off. A day with
 * more than one is shaded. Asked and not answered is dashed. The name is on every bar, so color is never the only sign.
 */
export function WeekBars({ monday, off, today, names, full = false, month, tall = false }: { monday: string; off: Off[]; today: string; /** What a bar calls each person. */ names: Map<string, string>; /** The whole name where there is room. */ full?: boolean; /** Days outside it are greyed. */ month?: string; tall?: boolean }) {
  const { days, here, shared } = weekOf(monday, off);
  const lanes: Off[][] = [];
  for (const o of here) {
    const lane = lanes.find((l) => l.every((p) => p.last < o.first || p.first > o.last));
    if (lane) lane.push(o);
    else lanes.push([o]);
  }
  const at = (day: string) => days.indexOf(day);
  const height = lanes.length * (BAR + 4) + 34;
  return (
    <div aria-hidden="true" className="relative grid grid-cols-7" style={{ height: tall ? Math.max(height, 72) : height }}>
      {days.map((day, i) => {
        const outside = month !== undefined && !day.startsWith(month);
        return (
          <span key={day} data-shared={shared.includes(day) || undefined} className={`flex items-start justify-center border-l border-divider pt-1 text-[13px] tabular-nums first:border-l-0 ${outside ? "font-normal text-text-muted" : "font-semibold"} ${shared.includes(day) ? "bg-warning-bg" : i > 4 ? "bg-surface-subtle" : ""}`}>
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
              className={`absolute flex items-center overflow-hidden px-1.5 max-[759px]:px-0.5 text-xs font-semibold whitespace-nowrap ${o.asked ? "border-2 border-dashed border-text bg-surface text-text" : ""} ${o.first >= monday ? "rounded-l-(--radius)" : ""} ${o.last <= days[6]! ? "rounded-r-(--radius)" : ""}`}
              style={{
                top: 30 + i * (BAR + 4),
                height: BAR,
                left: `calc(${(from / 7) * 100}% + 3px)`,
                width: `calc(${((to - from + 1) / 7) * 100}% - 6px)`,
                ...(o.asked ? {} : { background: tint.bg, color: tint.fg, boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${tint.fg} 35%, transparent)` }),
              }}
            >
              {full ? (
                <>
                  <span className="min-[760px]:hidden">{names.get(o.who)}</span>
                  <span className="max-[759px]:hidden">{o.name}</span>
                </>
              ) : (
                names.get(o.who)
              )}
            </span>
          );
        }),
      )}
    </div>
  );
}
