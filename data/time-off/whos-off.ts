import { addDays, weekdayOf, WEEKDAY_NAMES, weekStart } from "@/data/communications/days";
import { rowWords, type Days, type Off } from "./model";

/**
 * Who's off on Home (story 24.3): this week, and what is coming in four weeks. It is made from days that have a yes and
 * carries names and days only.
 */

export type ThisWeek = { id: string; who: string; name: string; line: string; today: boolean };
export type Coming = { id: string; who: string; name: string; line: string };
export type WhosOff = { week: ThisWeek[]; coming: Coming[]; next: { name: string; from: string } | null; /** The viewer is off this week too. */ selfOff: boolean };

export const SOON_DAYS = 28;

const dayName = (day: string) => WEEKDAY_NAMES[weekdayOf(day)];
const partWords = (part: Days["part"]) => (part === "all" ? "" : `, ${part}`);
const nextWorkday = (day: string): string => {
  const next = addDays(day, 1);
  return weekdayOf(next) % 6 === 0 ? nextWorkday(next) : next;
};

/** The first weekday after `off` that no other whole-day yes of theirs covers. */
function backDay(off: Off, theirs: Off[]): string {
  let day = nextWorkday(off.last);
  while (theirs.some((o) => o.part === "all" && o.first <= day && o.last >= day)) day = nextWorkday(day);
  return day;
}

function weekLine(off: Off, theirs: Off[], today: string, sunday: string): string {
  if (off.first <= today) {
    const back = backDay(off, theirs);
    const words = `Back ${back <= addDays(today, 6) ? dayName(back) : rowWords({ first: back, last: back, part: "all" })}`;
    return off.part === "all" ? words : `This ${off.part}`;
  }
  if (off.last > sunday) return rowWords(off);
  return `${off.first === off.last ? dayName(off.first) : `${dayName(off.first)} to ${dayName(off.last)}`}${partWords(off.part)}`;
}

/** `yes`: every stretch with a yes that is not over, by first day. */
export function whosOff(yes: Off[], viewer: string, today: string): WhosOff {
  const ahead = yes.filter((o) => o.last >= today);
  const others = ahead.filter((o) => o.who !== viewer);
  const sunday = addDays(weekStart(today), 6);
  const week = new Map<string, ThisWeek>();
  for (const off of others.filter((o) => o.first <= sunday)) {
    const theirs = others.filter((o) => o.who === off.who);
    const line = weekLine(off, theirs, today, sunday);
    const row = week.get(off.who);
    // One row a person. A stretch they are already said to be back from is not said again.
    if (!row) week.set(off.who, { id: off.id, who: off.who, name: off.name, line, today: off.first <= today });
    else if (!(row.today && off.first < backDay(theirs[0]!, theirs))) row.line += ` · ${line}`;
  }
  const later = others.filter((o) => o.first > sunday);
  return {
    week: [...week.values()].sort((a, b) => Number(b.today) - Number(a.today)),
    coming: later.filter((o) => o.first <= addDays(today, SOON_DAYS)).map((o) => ({ id: o.id, who: o.who, name: o.name, line: `${rowWords(o)}${partWords(o.part)}` })),
    next: later[0] ? { name: later[0].name, from: later[0].first } : null,
    selfOff: ahead.some((o) => o.who === viewer && o.first <= sunday),
  };
}
