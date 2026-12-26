import { sql } from "drizzle-orm";
import { addDays } from "@/src/communications/days";
import { churchDate } from "@/src/core/church-date";
import { getDb } from "@/src/platform/db";
import { AHEAD_MAX, answerers, firstName, meets, readersWords, waitingWords, type Days, type Deciders, type Off } from "@/src/time-off/model";
import { countWaitingFor, readForHome, readOthers, readOwn, type Row } from "@/src/time-off/queries";
import { timeOffSettings } from "@/src/time-off/schema";
import { SOON_DAYS, whosOff, type WhosOff } from "@/src/time-off/whos-off";
import { assertAccess, withAccess, withCountAccess, type Actor } from "./index";
import { closed, decides, stampOf, USE } from "./time-off-change";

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
  /** Put in for them by someone who answers. */
  added: boolean;
  /** The days with a yes that a request is about to replace, or asked to. Null: it replaces nothing. */
  instead: Days | null;
  /** Other days asked for in place of these, waiting. */
  changeTo: Days | null;
  /** A yes that is not over: it can be changed or cancelled. */
  open: boolean;
  /** Answered, and not put away yet. */
  unseen: boolean;
};

const daysOf = (r: Row | undefined): Days | null => (r ? { first: r.first, last: r.last, part: r.part } : null);
const insteadOf = (r: Row, rows: Row[]) => daysOf(r.state === "yes" ? undefined : rows.find((o) => o.id === r.replaces && o.state === "yes"));

/** `rows`: what was read with it, where the days it replaces and a change of it are. */
const mine = (r: Row, d: Deciders, rows: Row[], today: string): MyTimeOff => ({
  id: r.id,
  stamp: stampOf(r),
  first: r.first,
  last: r.last,
  part: r.part,
  state: r.state as MyTimeOff["state"],
  note: r.note,
  reason: r.reason,
  by: r.answeredBy ? firstName(r.answeredBy) : "",
  added: r.addedBy !== null,
  instead: insteadOf(r, rows),
  changeTo: daysOf(rows.find((o) => o.replaces === r.id && o.state === "asked")),
  open: r.state === "yes" && r.last >= today,
  line: r.state === "asked" ? waitingWords(r.personId, d) : !r.answeredBy ? "" : r.addedBy ? `Added by ${firstName(r.answeredBy)}` : `${r.state === "yes" ? "Yes" : "No"} from ${firstName(r.answeredBy)}`,
  unseen: r.state !== "asked" && r.answerSeenAt === null,
});

const offOf = (r: Row): Off => ({ id: r.id, who: r.personId, name: r.name, first: r.first, last: r.last, part: r.part, asked: r.state === "asked" });

export type ToAnswer = Days & { id: string; stamp: string; personId: string; name: string; note: string; /** Everyone else on these days. */ others: Off[]; /** So long ago that who else was off is not read. */ old: boolean; /** The days these would replace. */ instead: Days | null };
export type Cancelled = Days & { id: string; name: string };
export type TimeOffHome = { today: string; toAnswer: ToAnswer[]; cancelled: Cancelled[]; news: MyTimeOff[]; mine: MyTimeOff[]; off: WhosOff };

/** Home goes back this far for who else was off, for a request answered late. */
const BACK_DAYS = 31;

/**
 * Home's rows and Who's off, in one read. Null, and nothing recorded, when there is nothing for this person. Who's off
 * is names and days of a yes only; notes, waiting requests and a no stay with who may see them.
 */
export async function getTimeOffHome(actor: Actor | null, now: Date = new Date()): Promise<TimeOffHome | null> {
  return withAccess<TimeOffHome | null>(
    actor,
    { permission: USE, action: "time_off.home_listed", record: { type: "time_off" }, details: (r) => ({ toAnswer: r.toAnswer.length, own: r.news.length + r.mine.length, cancelled: r.cancelled.length, off: r.off.week.length + r.off.coming.length }) },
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
          others: rows.filter((o) => o.personId !== r.personId && (o.state === "asked" || o.state === "yes") && meets(r, o)).map(offOf),
          old: r.first < from,
          instead: insteadOf(r, rows),
        }));
      const cancelled = rows
        .filter((r) => r.state === "cancelled" && r.answeredById === a.userId && r.answerSeenAt === null)
        .map((r) => ({ id: r.id, name: r.name, first: r.first, last: r.last, part: r.part }));
      const own = rows.filter((r) => r.personId === a.userId && r.state !== "cancelled").map((r) => mine(r, deciders, rows, today));
      const news = own.filter((r) => r.unseen);
      const soon = own.filter((r) => r.state === "asked" || (r.state === "yes" && r.last >= today && r.first <= addDays(today, SOON_DAYS)));
      const off = whosOff(rows.filter((r) => r.state === "yes").map(offOf), a.userId, today);
      const nothing = toAnswer.length + cancelled.length + news.length + soon.length + off.week.length + off.coming.length === 0 && !off.next;
      return nothing ? null : { today, toAnswer, cancelled, news, mine: soon, off };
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

export type AskForm = { today: string; readers: string; /** Who would answer, by first name. */ to: string | null; others: Off[] };

/** For the Ask sheet: who else is off, and who will read the note. */
export async function getAskForm(actor: Actor | null, now: Date = new Date()): Promise<AskForm> {
  return withAccess<AskForm>(actor, { permission: USE, action: "time_off.ask_opened", record: { type: "time_off" }, details: (r) => ({ count: r.others.length }) }, async (tx, a) => {
    const today = churchDate(now);
    const found = await readOthers(tx, a.userId, today, today, addDays(today, AHEAD_MAX));
    if (!found) throw closed();
    const [to] = answerers(a.userId, found.deciders);
    return { today, readers: readersWords(a.userId, found.deciders), to: to ? firstName(to.name) : null, others: found.rows.map(offOf) };
  });
}

export type MyYear = { today: string; year: string; decides: boolean; coming: MyTimeOff[]; earlier: MyTimeOff[] };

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
      const own = found.rows.map((r) => mine(r, found.deciders, found.rows, today));
      const coming = own.filter((r) => (r.state === "asked" ? shown === today.slice(0, 4) || (r.first <= `${shown}-12-31` && r.last >= `${shown}-01-01`) : r.last >= today));
      return { today, year: shown, decides: decides(found.deciders, a.userId), coming, earlier: own.filter((r) => r.state === "yes" && r.last < today).reverse() };
    },
  );
}
