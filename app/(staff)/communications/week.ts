import type { Plan } from "@/src/access/communications";
import { addDays, dayInWeek, shortDay, weekdayOf, weekLabel, weekStart } from "@/src/communications/days";
import type { PlaceRule } from "@/src/communications/model";
import { dayWords } from "@/src/communications/next";
import type { MoveOption } from "./over-controls";

export type PlanRow = Plan["rows"][number];

export const firstName = (name: string) => name.trim().split(/\s+/)[0]!;

/** One thing in one channel on one day: in several of its places at once when they say the same. */
export type Line = {
  key: string;
  itemId: string;
  title: string;
  day: string;
  /** Which part of the channel, and what was written about it: "Pre-service and lobby", "Featured". */
  where: string;
  owner: string;
  mine: boolean;
  ready: boolean;
  /** How late, or where its design is. What is only due says so by its day. */
  chip: { words: string; tone: "danger" | "warning" | "design" } | null;
  places: { id: string; version: number }[];
};

export type Channel = {
  name: string;
  icon: PlaceRule["icon"];
  /** The one day everything in it goes out; null when there are several, and each line says its own. */
  day: string | null;
  lines: Line[];
  /** For the lead: places in it with more than fits. */
  over: { placeId: string; words: string; rows: { row: PlanRow; place: PlaceRule }[] }[];
  /** Empty only because it has all gone out, for someone who only reads. */
  gone: boolean;
};

const COUNT = ["none", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const count = (n: number) => COUNT[n] ?? String(n);
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const small = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** What a place's name says beyond its channel's: "Lobby slides" in Slides is "Lobby". */
export function partOf(place: string, channel: string): string {
  const at = place.toLowerCase().indexOf(channel.toLowerCase());
  if (at < 0) return place;
  return capital(`${place.slice(0, at)} ${place.slice(at + channel.length)}`.replace(/\s+/g, " ").replace(/^[\s,:–-]+|[\s,:–-]+$/g, ""));
}

const together = (parts: string[]) => {
  const said = [...new Set(parts.filter(Boolean))].map((p, i) => (i === 0 ? p : small(p)));
  return said.length < 2 ? (said[0] ?? "") : `${said.slice(0, -1).join(", ")} and ${said.at(-1)}`;
};

/** Late first, then what is still to come or not ready, soonest first, then what has gone out. */
const rank = (l: Line, today: string) => (l.chip?.tone === "danger" ? 0 : !l.ready || l.day >= today ? 1 : 2);
const byTurn = (today: string) => (a: Line, b: Line) => rank(a, today) - rank(b, today) || a.day.localeCompare(b.day);

/**
 * Story 22.10: the week by channel (places that share a column on the calendar), the one that goes out next first and
 * empty ones last. Someone who only reads sees what is still to come. Pure.
 */
export function channelsOf(plan: Pick<Plan, "today" | "weeks" | "places" | "rows" | "overdue" | "canManage">): Channel[] {
  const { today, canManage } = plan;
  const monday = plan.weeks[0]!;
  const now = monday === weekStart(today);
  const here = new Set(plan.rows.map((r) => r.itemPlaceId));
  // Late things from weeks before stay in sight until they are ready.
  const older: PlanRow[] = now ? plan.overdue.filter((p) => !here.has(p.itemPlaceId)).map((p) => ({ ...p, dateId: p.itemPlaceId, eventDate: null, itemOwnerId: p.ownerId, state: "to_do", mine: false })) : [];
  const rows = [...plan.rows, ...older];
  const used = plan.places.filter((p) => p.inUse || rows.some((r) => r.placeId === p.id));

  const channels = [...new Set(used.map((p) => p.columnName))].map((name): Channel => {
    const places = used.filter((p) => p.columnName === name);
    const groups = new Map<string, { row: PlanRow; place: PlaceRule; chip: Line["chip"] }[]>();
    for (const place of places) {
      for (const row of rows.filter((r) => r.placeId === place.id)) {
        const chip = lineChip(row, today);
        const key = [row.itemId, row.day, row.ownerId, row.state, chip?.words].join("|");
        groups.set(key, [...(groups.get(key) ?? []), { row, place, chip }]);
      }
    }
    const all = [...groups].map(([key, of]): Line => {
      const { row, chip } = of[0]!;
      const details = [...new Set(of.map((x) => x.row.detail.trim()).filter(Boolean))];
      return {
        key,
        itemId: row.itemId,
        title: row.title,
        day: row.day,
        where: [together(of.map((x) => partOf(x.place.name, name))), ...details].filter(Boolean).join(" · "),
        owner: firstName(row.owner),
        mine: of.some((x) => x.row.mine),
        ready: row.state === "ready",
        chip,
        places: of.map((x) => ({ id: x.row.itemPlaceId, version: x.row.version })),
      };
    });
    const lines = (canManage || !now ? all : all.filter((l) => l.day >= today)).sort(byTurn(today));
    const days = new Set(lines.map((l) => l.day));
    const weekdays = new Set(places.map((p) => p.weekday));
    const usual = weekdays.size === 1 ? places[0]!.weekday : null;
    return {
      name,
      icon: places[0]!.icon,
      day: days.size === 1 ? lines[0]!.day : days.size === 0 && usual !== null ? dayInWeek(monday, usual) : null,
      lines,
      over: canManage ? places.flatMap((place) => overOf(place, places.length === 1, rows, monday, today)) : [],
      gone: lines.length === 0 && all.length > 0,
    };
  });
  const turn = byTurn(today);
  return channels.sort((a, b) => Number(a.lines.length === 0) - Number(b.lines.length === 0) || (a.lines[0] && b.lines[0] ? turn(a.lines[0], b.lines[0]) : 0));
}

function lineChip(row: PlanRow, today: string): Line["chip"] {
  if (row.state === "ready") return null;
  if (row.due.kind === "late") return { words: dayWords(row.day, today).words, tone: "danger" };
  if (!row.design || row.design.state === "done") return null;
  return row.design.late ? { words: "Design late", tone: "warning" } : { words: "Waiting for the design", tone: "design" };
}

/** A place with more in it this week than it has spots, while something can still be moved. */
function overOf(place: PlaceRule, alone: boolean, rows: PlanRow[], monday: string, today: string): Channel["over"] {
  const here = rows.filter((r) => r.placeId === place.id && weekStart(r.day) === monday);
  const ahead = here.filter((r) => r.day >= today);
  if (place.spots === null || here.length <= place.spots || ahead.length === 0) return [];
  const words = `there is room for ${count(place.spots)}, and ${count(here.length)} are planned.`;
  return [{ placeId: place.id, words: alone ? capital(words) : `${place.name}: ${words}`, rows: ahead.map((row) => ({ row, place })) }];
}

/**
 * The weeks a day could move to: not past, before the event, not one it already has there; weeks with room first.
 * `takenDays` are the days this item already has in this place.
 */
export function moveOptions(plan: Pick<Plan, "today" | "counts">, place: PlaceRule, row: PlanRow, takenDays: string[]): MoveOption[] {
  const here = weekStart(row.day);
  const weekday = place.weekday ?? weekdayOf(row.day);
  const options = Array.from({ length: 16 }, (_, i) => addDays(weekStart(plan.today), 7 * i)).flatMap((monday) => {
    const day = dayInWeek(monday, weekday);
    if (monday === here || day < plan.today || takenDays.includes(day) || (row.eventDate !== null && day >= row.eventDate)) return [];
    const used = plan.counts[`${place.id}:${monday}`] ?? 0;
    const room = place.spots === null || used < place.spots;
    const line = place.spots === null ? `${used} there` : room ? `${used} of ${place.spots}` : `${used} of ${place.spots}, full`;
    return [{ day, label: place.weekday === null ? shortDay(day) : weekLabel(monday), line, room, distance: Math.abs(Date.parse(day) - Date.parse(row.day)) }];
  });
  return options
    .sort((a, b) => Number(b.room) - Number(a.room) || a.distance - b.distance)
    .slice(0, 6)
    .map(({ day, label, line }) => ({ day, label, line }));
}
