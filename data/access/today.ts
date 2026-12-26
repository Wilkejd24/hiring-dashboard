/**
 * Today (story 18.1), the staff home, through the data access layer. One read,
 * one transaction, one `today.listed` event with counts only: every list is
 * read for all roles at once, never once per person or role. What a viewer may
 * not see or do is left out here, not in the page. Nothing here writes to a
 * candidate; a GET never confirms, books or declines anything.
 */

import { withAccess, withCountAccess, type Actor } from "./index";
import { countTodayTx } from "./today-count";
import { todayTx } from "./today-read";
import type { TodayData } from "./today-shapes";

export type { TodayRow } from "@/data/hiring/today";
export type { TodayData, TodayDocument, TodayInterview, TodayRole } from "./today-shapes";
export { setLater, type LaterInput } from "./today-later";
export { getTodayContact, type TodayContact } from "./today-contact";

export async function getToday(actor: Actor | null, now: Date = new Date()): Promise<TodayData> {
  return withAccess(
    actor,
    {
      permission: "candidate.view",
      action: "today.listed",
      record: { type: "role" },
      details: (r) => ({ waitingCount: r.waiting.length, interviewCount: r.today.length + r.later.length, newCount: r.newByRole.reduce((n, x) => n + x.count, 0), quietCount: r.quiet.length, roleCount: r.roles.length }),
    },
    (tx, a, read) => todayTx(tx, a, read, now),
  );
}

/** The menu's number beside Today: the rows "Needs you today" has on Home. */
export function countTodayForMenu(actor: Actor | null, now: Date = new Date()): Promise<number> {
  return withCountAccess(actor, { permission: "candidate.view", action: "today.menu_counted", record: { type: "role" } }, (tx, a, read) => countTodayTx(tx, a, read, now));
}
