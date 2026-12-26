import { addDays } from "@/data/communications/days";
import { churchDate } from "@/data/core/church-date";
import { waitsFor, type Days, type Off } from "@/data/time-off/model";
import { isMonth, monthWeeks } from "@/data/time-off/month";
import { readEveryone, type Row } from "@/data/time-off/queries";
import { withAccess, type Actor } from "./index";
import { decides, stampOf, USE } from "./time-off-change";
import { firstNameOrAll } from "@/data/core/first-name";

/**
 * Everyone's time off (story 24.3), for the approver: a month with a bar for each person, and each
 * person's days of one year. For anyone else, an admin too, there is nothing. A note goes out only with a request that
 * waits and is this person's to answer. Never a no, nor its reason.
 */

export type Stretch = Days & { id: string; stamp: string; /** A yes or waiting. */ asked: boolean; added: boolean; by: string; note: string };
export type PersonYear = { id: string; name: string; days: Stretch[] };
export type Everyone = { today: string; month: string; year: string; off: Off[]; people: PersonYear[] };

export async function getEveryone(actor: Actor | null, at: { month?: string | null; year?: string | null } = {}, now: Date = new Date()): Promise<Everyone | null> {
  return withAccess<Everyone | null>(
    actor,
    { permission: USE, action: "time_off.everyone_listed", record: { type: "time_off" }, details: (r) => ({ bars: r.off.length, people: r.people.length }) },
    async (tx, a) => {
      const today = churchDate(now);
      const month = isMonth(at.month) ? at.month : today.slice(0, 7);
      const year = at.year && /^20\d\d$/.test(at.year) ? at.year : today.slice(0, 4);
      const weeks = monthWeeks(month);
      const [from, to] = [weeks[0]!, addDays(weeks.at(-1)!, 6)];
      const [first, last] = [`${year}-01-01`, `${year}-12-31`];
      const found = await readEveryone(tx, today, from < first ? from : first, to > last ? to : last);
      if (!found || !decides(found.approver, a.userId)) return null;
      const { approver, rows } = found;
      const off = rows.filter((r) => r.first <= to && r.last >= from).map((r) => ({ id: r.id, who: r.personId, name: r.name, first: r.first, last: r.last, part: r.part, asked: r.state === "asked" }));
      const note = (r: Row) => (r.state === "asked" && waitsFor(r.personId, approver)?.id === a.userId ? r.note : "");
      const people = new Map<string, PersonYear>();
      for (const r of rows.filter((r) => r.first <= last && r.last >= first)) {
        const person = people.get(r.personId) ?? { id: r.personId, name: r.name, days: [] };
        person.days.push({ id: r.id, stamp: stampOf(r), first: r.first, last: r.last, part: r.part, asked: r.state === "asked", added: r.addedBy !== null, by: r.answeredBy && r.answeredById !== r.personId ? firstNameOrAll(r.answeredBy) : "", note: note(r) });
        people.set(r.personId, person);
      }
      return { today, month, year, off, people: [...people.values()].sort((x, y) => x.name.localeCompare(y.name) || x.id.localeCompare(y.id)) };
    },
  );
}
