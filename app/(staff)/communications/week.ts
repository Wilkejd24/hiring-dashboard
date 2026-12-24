import type { Plan } from "@/src/access/communications";
import { addDays, dayInWeek, shortDay, weekdayOf, weekLabel, weekStart } from "@/src/communications/days";
import type { PlaceRule } from "@/src/communications/model";
import type { MoveOption } from "./over-controls";

export type PlanRow = Plan["rows"][number];

/** "1 of 1", "3 of 2: one too many", or just how many when there is no limit. */
export function spotsLine(used: number, spots: number | null): { text: string; over: boolean } {
  if (spots === null) return { text: used === 0 ? "" : String(used), over: false };
  const extra = used - spots;
  if (extra <= 0) return { text: `${used} of ${spots}`, over: false };
  return { text: `${used} of ${spots}: ${extra === 1 ? "one" : extra} too many`, over: true };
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
