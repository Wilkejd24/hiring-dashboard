import { and, eq, gte, isNull, lte, sql } from "drizzle-orm";
import { churchDate } from "@/src/core/church-date";
import { user } from "@/src/core/schema";
import { can, receiptsOpenFor } from "@/src/identity/permissions";
import { getActorStateTx } from "@/src/identity/users";
import type { Tx } from "@/src/platform/db";
import { listAccounts, listChartYears } from "@/src/receipts/accounts";
import { pickChartYear } from "@/src/receipts/chart-year";
import { effectiveMilesX100, rateForDate, summarizeTrips, type MileageSummary } from "@/src/receipts/mileage";
import { listRates } from "@/src/receipts/rates";
import { receiptHandInItem, receiptTrip } from "@/src/receipts/schema";
import { readReceiptSettings } from "@/src/receipts/settings";
import { periodRange, type SpendingDates, type SpendingPeriod, MILEAGE, NO_ACCOUNT } from "@/src/receipts/spending";
import { withAccess, type Actor } from "./index";

/**
 * Spending by account (story 21.5). Reads only. A category is an account number. Its figures for all staff come from
 * one grouped query that returns sums: it never loads another person's receipts. Without finance access that query
 * returns a row only for a category the person has spent in themselves in the period (the database drops the others),
 * so someone else's category and one that does not exist answer alike. Events hold nothing of what was read.
 *
 * The page's one Mine or Everyone switch (story 21.8) is decided here: a view returns the lines it may show, each
 * with the amount to show, and a total that is their sum. The page adds nothing of its own.
 */

export type SpendingView = "mine" | "everyone";

export type SpendingCategory = {
  /** The account number; `NO_ACCOUNT` for receipts with none. */
  key: string;
  number: string | null;
  name: string;
  /** The amount the view shows: the person's own under Mine, all staff's under Everyone. */
  cents: number;
  mineCents: number;
  /** How many of the person's own receipts are in it. */
  receipts: number;
};

/** The trips the view shows, and the person's own part of them. */
export type SpendingMileage = MileageSummary & { yoursCents: number };

/** `splitOfCents` is the receipt's total when this category holds only a part of it. */
export type SpendingReceipt = { id: string; vendor: string; date: string; cents: number; splitOfCents: number | null };
export type PersonTotal = { name: string; cents: number };

export type EveryoneDetail = {
  view: "everyone";
  key: string;
  number: string | null;
  name: string;
  totalCents: number;
  yoursCents: number;
  /** Finance access only. */
  people?: PersonTotal[];
};

export type MineDetail = {
  view: "mine";
  key: string;
  number: string;
  name: string;
  totalCents: number;
  receipts: SpendingReceipt[];
};

export type MileageDetail = { view: "mine"; key: typeof MILEAGE; summary: MileageSummary } | { view: "everyone"; key: typeof MILEAGE; summary: MileageSummary; yoursCents: number; people: PersonTotal[] };

export type Spending = {
  finance: boolean;
  view: SpendingView;
  /** The sum of the lines: `categories` and `mileage`. */
  totalCents: number;
  categories: SpendingCategory[];
  /** Null when the view has no mileage line. */
  mileage: SpendingMileage | null;
  /** The line asked for. Null when none was, or when the view does not have it. */
  open: MineDetail | EveryoneDetail | MileageDetail | null;
};

type Range = { from: string; to: string; year: number };

/** `dates` only counts for the period "custom". */
export type SpendingInput = { period: SpendingPeriod; dates?: SpendingDates; category?: string | null; view?: SpendingView };

/** Every counted part of every saved receipt in the period: a split's amount, or the whole total of one not split. */
const parts = ({ from, to }: Range) => sql`
  select r.id as receipt_id, r.owner_id, r.vendor, r.date, r.total_cents, a.number,
    coalesce(s.amount_cents, case when count(s.id) over (partition by r.id) <= 1 then r.total_cents end, 0) as cents
  from receipt r
  left join receipt_split s on s.receipt_id = r.id
  left join receipt_account a on a.id = s.account_id
  where not r.draft and r.date between ${from} and ${to}`;

type CategoryRow = { number: string | null; everyone: string | null; mine: string; receipts: number };

/** One row a category: the person's sum and everyone's, from the same parts. */
async function categoryRows(tx: Tx, range: Range, userId: string, finance: boolean): Promise<CategoryRow[]> {
  const found = await tx.execute(sql`
    select p.number,
      case when p.number is null then null else sum(p.cents) end as everyone,
      coalesce(sum(p.cents) filter (where p.owner_id = ${userId}), 0) as mine,
      (count(distinct p.receipt_id) filter (where p.owner_id = ${userId}))::int as receipts
    from (${parts(range)}) p
    group by p.number
    having bool_or(p.owner_id = ${userId}) or (${finance} and p.number is not null)`);
  return found.rows as CategoryRow[];
}

/** The person's own receipts behind a category. Never anyone else's. */
async function myReceipts(tx: Tx, range: Range, userId: string, number: string | null): Promise<SpendingReceipt[]> {
  const found = await tx.execute(sql`
    select p.receipt_id as id, p.vendor, p.date::text as date, p.total_cents as total, sum(p.cents) as cents
    from (${parts(range)}) p
    where p.owner_id = ${userId} and p.number is not distinct from ${number}
    group by p.receipt_id, p.vendor, p.date, p.total_cents
    order by p.date desc, p.receipt_id desc`);
  return (found.rows as { id: string; vendor: string; date: string; total: number | null; cents: string }[]).map((r) => {
    const cents = Number(r.cents);
    return { id: r.id, vendor: r.vendor, date: r.date, cents, splitOfCents: r.total === null || r.total === cents ? null : r.total };
  });
}

/** Each person's sum for one category. For finance access only: the caller checks. */
async function peopleTotals(tx: Tx, range: Range, number: string): Promise<PersonTotal[]> {
  const found = await tx.execute(sql`
    select u.name, sum(p.cents) as cents
    from (${parts(range)}) p
    join ${user} u on u.id = p.owner_id
    where p.number = ${number}
    group by u.id, u.name
    order by sum(p.cents) desc, u.name`);
  return (found.rows as { name: string; cents: string }[]).map((r) => ({ name: r.name, cents: Number(r.cents) }));
}

/** Account names by number: the period year's chart, else the latest chart that has the number. */
async function accountNames(tx: Tx, year: number): Promise<Map<string, string>> {
  const years = (await listChartYears(tx)).map((y) => y.year);
  const chosen = pickChartYear(years, year);
  const names = new Map<string, string>();
  // The chosen year last, so that its names win.
  for (const y of [...years].sort((a, b) => a - b).filter((y) => y !== chosen).concat(chosen === null ? [] : [chosen])) {
    for (const a of await listAccounts(tx, y)) names.set(a.number, a.name);
  }
  return names;
}

type TripPart = { ownerId: string; name: string; totalMilesX100: number; rate: number | null };

/** The period's trips, one person's or everyone's, each at its rate as the mileage page works it out. */
async function tripParts(tx: Tx, range: Range, ownerId: string | null): Promise<TripPart[]> {
  const rates = await listRates(tx);
  const rows = await tx
    .select({
      ownerId: receiptTrip.ownerId,
      name: user.name,
      date: receiptTrip.date,
      miles: receiptTrip.miles,
      roundTrip: receiptTrip.roundTrip,
      state: receiptTrip.state,
      heldId: receiptHandInItem.id,
      heldRate: receiptHandInItem.rate,
    })
    .from(receiptTrip)
    .innerJoin(user, eq(user.id, receiptTrip.ownerId))
    .leftJoin(receiptHandInItem, and(eq(receiptHandInItem.tripId, receiptTrip.id), isNull(receiptHandInItem.releasedAt)))
    .where(and(gte(receiptTrip.date, range.from), lte(receiptTrip.date, range.to), ownerId === null ? undefined : eq(receiptTrip.ownerId, ownerId)));
  return rows.map((r) => ({
    ownerId: r.ownerId,
    name: r.name,
    totalMilesX100: effectiveMilesX100(r),
    // A trip a hand-in holds keeps the rate it was handed in at (src/receipts/trips.ts).
    rate: r.state !== "to_hand_in" && r.heldId ? r.heldRate : (rateForDate(rates, r.date)?.rate ?? null),
  }));
}

function byPerson(trips: TripPart[]): PersonTotal[] {
  const owners = new Map<string, TripPart[]>();
  for (const t of trips) owners.set(t.ownerId, [...(owners.get(t.ownerId) ?? []), t]);
  return [...owners.values()].map((t) => ({ name: t[0]!.name, cents: summarizeTrips(t).cents })).sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name));
}

const NO_ACCOUNT_NAME = "No account yet";
const byNumber = (a: { number: string | null }, b: { number: string | null }) => Number(a.number ?? Infinity) - Number(b.number ?? Infinity);

/**
 * The one calculation behind the Spending page and Home's card: a period's figures for `userId`, in one view.
 * `finance` widens what Everyone holds; it never changes the person's own figures.
 *
 * Mine: the person's own categories and mileage. Everyone without finance access: all staff's sum for each category
 * the person has spent in, and nothing that stays one's own (mileage, receipts with no account). Everyone with finance
 * access: every category and all trips. Receipts with no account are in nobody's Everyone.
 */
async function spendingTx(tx: Tx, userId: string, finance: boolean, input: SpendingInput, now: Date): Promise<Spending> {
  const range = periodRange(input.period, churchDate(now), input.dates);
  const names = await accountNames(tx, range.year);
  const nameOf = (number: string) => names.get(number) ?? "Account";
  // Without finance access the database returns only categories the person has spent in.
  const rows = await categoryRows(tx, range, userId, finance);
  const key = input.category || null;
  // An address that names no view opens on Mine, except a link to a category only others spent in (finance only:
  // nobody else has its row), which has nothing under Mine.
  const view: SpendingView = input.view ?? (rows.some((r) => r.number === key && r.receipts === 0) ? "everyone" : "mine");
  const all = view === "everyone";

  const categories: SpendingCategory[] = rows
    .filter((r) => (all ? r.number !== null : r.receipts > 0))
    .map((r) => ({
      key: r.number ?? NO_ACCOUNT,
      number: r.number,
      name: r.number === null ? NO_ACCOUNT_NAME : nameOf(r.number),
      cents: Number(all ? r.everyone : r.mine),
      mineCents: Number(r.mine),
      receipts: r.receipts,
    }))
    // Most first; "No account yet" last.
    .sort((x, y) => Number(x.number === null) - Number(y.number === null) || y.cents - x.cents || byNumber(x, y));

  // Other people's trips are loaded for finance access alone.
  const trips = await tripParts(tx, range, finance && all ? null : userId);
  const shown = !all || finance ? trips : [];
  const myMileage = summarizeTrips(trips.filter((t) => t.ownerId === userId));
  const mileage = shown.length > 0 ? { ...summarizeTrips(shown), yoursCents: myMileage.cents } : null;

  let open: Spending["open"] = null;
  if (key === MILEAGE) {
    if (finance && mileage) {
      open = all ? { view: "everyone", key, summary: summarizeTrips(shown), yoursCents: myMileage.cents, people: byPerson(shown) } : { view: "mine", key, summary: myMileage };
    }
  } else if (key !== null) {
    // Only a line the view shows can be opened.
    const line = categories.find((c) => c.key === key);
    if (line) {
      const { number, name } = line;
      if (all) {
        open = { view: "everyone", key, number, name, totalCents: line.cents, yoursCents: line.mineCents, ...(finance ? { people: await peopleTotals(tx, range, number!) } : {}) };
      } else {
        open = { view: "mine", key, number: number ?? NO_ACCOUNT, name, totalCents: line.cents, receipts: await myReceipts(tx, range, userId, number) };
      }
    }
  }

  return { finance, view, totalCents: categories.reduce((sum, c) => sum + c.cents, 0) + (mileage?.cents ?? 0), categories, mileage, open };
}

/**
 * What the Spending page shows for a period. `category` and `view` come from the address and are trusted for nothing:
 * a category the person may not see is simply not there. Null when the module is closed to the person.
 */
export async function getSpending(actor: Actor | null, input: SpendingInput, now: Date = new Date()): Promise<Spending | null> {
  return withAccess<Spending | null>(
    actor,
    { permission: "receipts.use", action: "receipt_spending.viewed", record: { type: "receipt_spending" } },
    async (tx, a) => {
      if (!receiptsOpenFor((await readReceiptSettings(tx)).openTo, a)) return null;
      // Read again here: finance access switched off since the request began no longer counts.
      const finance = can((await getActorStateTx(tx, a.userId)) ?? a.appRole, "receipts.finance");
      return spendingTx(tx, a.userId, finance, input, now);
    },
  );
}

export type HomeSpending = { month: Spending; year: Spending };

/**
 * Home's card (story 19.6): this month and this year, the person's own only, from the Spending page's own calculation.
 * Read without finance access whoever asks, so nothing of anyone else's is loaded. Null when the module is closed.
 */
export async function getHomeSpending(actor: Actor | null, now: Date = new Date()): Promise<HomeSpending | null> {
  return withAccess<HomeSpending | null>(
    actor,
    { permission: "receipts.use", action: "receipt_spending.viewed", record: { type: "receipt_spending" } },
    async (tx, a) => {
      if (!receiptsOpenFor((await readReceiptSettings(tx)).openTo, a)) return null;
      return {
        month: await spendingTx(tx, a.userId, false, { period: "this_month" }, now),
        year: await spendingTx(tx, a.userId, false, { period: "this_year" }, now),
      };
    },
  );
}
