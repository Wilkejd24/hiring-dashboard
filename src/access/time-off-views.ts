import { sql } from "drizzle-orm";
import { addDays } from "@/src/communications/days";
import { churchDate } from "@/src/core/church-date";
import { getDb } from "@/src/platform/db";
import { AHEAD_MAX, answerers, firstName, meets, readersWords, waitingWords, type Days, type Deciders, type Off } from "@/src/time-off/model";
import { countWaitingFor, readForHome, readOthers, readOwn, type Row } from "@/src/time-off/queries";
import { timeOffSettings } from "@/src/time-off/schema";
import { assertAccess, withAccess, withCountAccess, type Actor } from "./index";
import { closed, stampOf, USE } from "./time-off-change";

/**
 * What time off shows (epic 24). Asking and seeing one's own is everyone's (`time_off.use`), once an admin has chosen
 * who answers. Being the approver or the backup is no permission: it is read from the setting in the same transaction,
 * so an admin who is neither reads no request and no note. Events hold ids and counts, never days, notes or reasons.
 */

export type MyTimeOff = Days & {
  id: string;
  stamp: string;
  state: "asked" | "yes" | "no";
  note: string;
  /** The line with a no. */
  reason: string;
  /** Who it waits for, or who answered. */
  line: string;
  by: string;
  /** Answered, and not put away yet. */
  unseen: boolean;
};

const mine = (r: Row, d: Deciders): MyTimeOff => ({
  id: r.id,
  stamp: stampOf(r),
  first: r.first,
  last: r.last,
  part: r.part,
  state: r.state as MyTimeOff["state"],
  note: r.note,
  reason: r.reason,
  by: r.answeredBy ? firstName(r.answeredBy) : "",
  line: r.state === "asked" ? waitingWords(r.personId, d) : r.answeredBy ? `${r.state === "yes" ? "Yes" : "No"} from ${firstName(r.answeredBy)}` : "",
  unseen: r.state !== "asked" && r.answerSeenAt === null,
});

const offOf = (r: Row): Off => ({ id: r.id, who: r.personId, name: r.name, first: r.first, last: r.last, part: r.part, asked: r.state === "asked" });

export type ToAnswer = Days & { id: string; stamp: string; personId: string; name: string; note: string; /** Everyone else on these days. */ others: Off[]; /** So long ago that who else was off is not read. */ old: boolean };
export type TimeOffHome = { today: string; toAnswer: ToAnswer[]; news: MyTimeOff[]; mine: MyTimeOff[] };

/** Home goes back this far for who else was off, for a request answered late. */
const BACK_DAYS = 31;
const SOON_DAYS = 28;

/** Home's rows, in one read. Null, and nothing recorded, when there is nothing for this person. */
export async function getTimeOffHome(actor: Actor | null, now: Date = new Date()): Promise<TimeOffHome | null> {
  return withAccess<TimeOffHome | null>(
    actor,
    { permission: USE, action: "time_off.home_listed", record: { type: "time_off" }, details: (r) => ({ toAnswer: r.toAnswer.length, own: r.news.length + r.mine.length }) },
    async (tx, a) => {
      const today = churchDate(now);
      const from = addDays(today, -BACK_DAYS);
      const found = await readForHome(tx, a.userId, today, from);
      if (!found) return null;
      const { deciders, rows } = found;
      const toAnswer = rows
        .filter((r) => r.state === "asked" && answerers(r.personId, deciders).some((p) => p.id === a.userId))
        .map((r): ToAnswer => ({
          id: r.id,
          stamp: stampOf(r),
          personId: r.personId,
          name: r.name,
          first: r.first,
          last: r.last,
          part: r.part,
          note: r.note,
          others: rows.filter((o) => o.personId !== r.personId && o.state !== "no" && meets(r, o)).map(offOf),
          old: r.first < from,
        }));
      const own = rows.filter((r) => r.personId === a.userId).map((r) => mine(r, deciders));
      const news = own.filter((r) => r.unseen);
      const soon = own.filter((r) => r.state === "asked" || (r.state === "yes" && r.last >= today && r.first <= addDays(today, SOON_DAYS)));
      return toAnswer.length + news.length + soon.length === 0 ? null : { today, toAnswer, news, mine: soon };
    },
  );
}

/**
 * The number on Home in the menu: requests waiting for this person. One statement for everyone else, and it says only
 * whether they are the approver or the backup.
 */
export async function countTimeOffForMenu(actor: Actor | null, now: Date = new Date()): Promise<number> {
  const request = { permission: USE, action: "time_off.menu_counted", record: { type: "time_off" } };
  const { userId } = await assertAccess(actor, request);
  const [job] = await getDb().select({ id: timeOffSettings.id }).from(timeOffSettings).where(sql`${userId} in (${timeOffSettings.approverId}, ${timeOffSettings.backupId})`);
  return job ? withCountAccess(actor, request, (tx, a) => countWaitingFor(tx, a.userId, churchDate(now))) : 0;
}

export type AskForm = { today: string; readers: string; others: Off[] };

/** For the Ask sheet: who else is off, and who will read the note. */
export async function getAskForm(actor: Actor | null, now: Date = new Date()): Promise<AskForm> {
  return withAccess<AskForm>(actor, { permission: USE, action: "time_off.ask_opened", record: { type: "time_off" }, details: (r) => ({ count: r.others.length }) }, async (tx, a) => {
    const today = churchDate(now);
    const found = await readOthers(tx, a.userId, today, today, addDays(today, AHEAD_MAX));
    if (!found) throw closed();
    return { today, readers: readersWords(a.userId, found.deciders), others: found.rows.map(offOf) };
  });
}

export type MyYear = { today: string; year: string; coming: MyTimeOff[]; earlier: MyTimeOff[] };

/** One's own, of one year. Null, and nothing recorded, while time off is not set up. */
export async function getMyTimeOff(actor: Actor | null, year: string | null = null, now: Date = new Date()): Promise<MyYear | null> {
  return withAccess<MyYear | null>(
    actor,
    { permission: USE, action: "time_off.own_listed", record: { type: "time_off" }, details: (r) => ({ count: r.coming.length + r.earlier.length }) },
    async (tx, a) => {
      const today = churchDate(now);
      const shown = year && /^20\d\d$/.test(year) ? year : today.slice(0, 4);
      const found = await readOwn(tx, a.userId, today, shown);
      if (!found) return null;
      const own = found.rows.map((r) => mine(r, found.deciders));
      const coming = own.filter((r) => (r.state === "asked" ? shown === today.slice(0, 4) || (r.first <= `${shown}-12-31` && r.last >= `${shown}-01-01`) : r.last >= today));
      return { today, year: shown, coming, earlier: own.filter((r) => r.state === "yes" && r.last < today).reverse() };
    },
  );
}
