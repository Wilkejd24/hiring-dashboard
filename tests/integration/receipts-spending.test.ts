// Story 21.5: spending by account. Above all: without finance access, "Everyone" is a total and nothing else, only for a
// category the person has spent in during the period. Every person, account and amount is made up.
import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { glance } from "@/app/(staff)/receipts/home-spending";
import { AccessRefusedError, type UserActor } from "@/src/access";
import { getHomeSpending, getSpending, type Spending } from "@/src/access/receipts-spending";
import { addAccount, addChartYear } from "@/src/access/receipts-setup";
import { periodName, periodRange, toPeriod, type SpendingPeriod } from "@/src/receipts/spending";
import { actorFor, addUser, auditEvents, giveReceiptsTo, ownerDb, resetDatabase } from "./helpers";

const NOW = new Date("2027-01-15T18:00:00Z");

let admin: UserActor, sam: UserActor, lee: UserActor, fin: UserActor;
let account: Record<string, string>;

const unwrap = <T>(r: { ok: true; data: T } | { ok: false; error: { message: string } }): T => {
  if (!r.ok) throw new Error(r.error.message);
  return r.data;
};

beforeEach(async () => {
  await resetDatabase();
  admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  sam = actorFor(await addUser({ email: "sam@example.org", name: "Sam Staff", appRole: "staff" }));
  lee = actorFor(await addUser({ email: "lee@example.org", name: "Lee Other", appRole: "staff" }));
  const f = await addUser({ email: "fin@example.org", name: "Finn Ance", appRole: "staff" });
  await ownerDb().execute(sql`UPDATE "user" SET finance_access = true WHERE id = ${f.id}`);
  await giveReceiptsTo("everyone");
  fin = { ...actorFor(f), receiptsLevel: "own", financeAccess: true };
  account = {};
  for (const [year, list] of [
    [2026, [["5100", "Old supplies"], ["5200", "Youth (old name)"]]],
    [2027, [["5100", "Office supplies"], ["5200", "Youth ministry"], ["5300", "Hospitality"]]],
  ] as const) {
    unwrap(await addChartYear(admin, { year, copyFrom: null }));
    for (const [number, name] of list) account[`${year}/${number}`] = unwrap(await addAccount(admin, { year, number, name, group: "" })).accountId;
  }
});

/** A saved receipt, straight into the tables. `splits` are [account key or null, cents]; none means not split. */
async function receipt(owner: UserActor, date: string | null, total: number, splits: [string | null, number][] = [], extra: { draft?: boolean; vendor?: string } = {}) {
  const id = uuidv7();
  await ownerDb().execute(
    sql`INSERT INTO receipt (id, owner_id, date, total_cents, vendor, draft) VALUES (${id}, ${owner.userId}, ${date}, ${total}, ${extra.vendor ?? "Maple Diner"}, ${extra.draft ?? false})`,
  );
  for (const [position, [key, cents]] of splits.entries()) {
    await ownerDb().execute(sql`INSERT INTO receipt_split (id, receipt_id, account_id, amount_cents, position) VALUES (${uuidv7()}, ${id}, ${key ? account[key]! : null}, ${cents}, ${position})`);
  }
  return id;
}

const trip = (owner: UserActor, date: string, miles: number) =>
  ownerDb().execute(sql`INSERT INTO receipt_trip (id, owner_id, date, miles_hundredths) VALUES (${uuidv7()}, ${owner.userId}, ${date}, ${miles})`);
const rate = () => ownerDb().execute(sql`INSERT INTO receipt_mileage_rate (id, starts_on, rate_ten_thousandths) VALUES (${uuidv7()}, '2020-01-01', 5000)`);

const spending = async (actor: UserActor, category?: string, view?: "mine" | "everyone", period: SpendingPeriod = "this_month"): Promise<Spending> =>
  (await getSpending(actor, { period, category, view }, NOW))!;
const rows = (s: Spending) => s.categories.map((c) => [c.number, c.name, c.mineCents, c.receipts]);

describe("periods", () => {
  it("are church days, across a year's end and a short month", () => {
    expect(periodRange("this_month", "2027-01-15")).toEqual({ from: "2027-01-01", to: "2027-01-31", year: 2027 });
    expect(periodRange("last_month", "2027-01-15")).toEqual({ from: "2026-12-01", to: "2026-12-31", year: 2026 });
    expect(periodRange("last_month", "2028-03-01")).toEqual({ from: "2028-02-01", to: "2028-02-29", year: 2028 });
    expect(periodRange("this_year", "2027-01-15")).toEqual({ from: "2027-01-01", to: "2027-12-31", year: 2027 });
    expect(periodRange("last_year", "2027-01-15")).toEqual({ from: "2026-01-01", to: "2026-12-31", year: 2026 });
    expect(periodName("last_month", "2027-01-15")).toBe("December");
    expect(periodName("last_year", "2027-01-15")).toBe("2026");
    expect(toPeriod("nonsense")).toBe("this_year");
  });
});

describe("one's own", () => {
  it("counts splits each in their category, leaves drafts and other days out, and equals the receipts behind it", async () => {
    const split = await receipt(sam, "2027-01-03", 3000, [["2027/5200", 2000], ["2027/5100", 1000]]);
    const whole = await receipt(sam, "2027-01-31", 525, [["2027/5200", 525]], { vendor: "Corner Shop" });
    await receipt(sam, "2027-01-04", 700); // no split
    await receipt(sam, "2027-01-05", 300, [[null, 300]]); // a split with no account
    await receipt(sam, "2027-01-06", 99999, [["2027/5200", 99999]], { draft: true });
    await receipt(sam, "2026-12-31", 88888, [["2026/5200", 88888]]);
    await receipt(sam, null, 77777, [["2027/5200", 77777]]);
    await receipt(lee, "2027-01-07", 4000, [["2027/5200", 4000]]);

    const all = await spending(sam);
    expect(rows(all)).toEqual([
      ["5200", "Youth ministry", 2525, 2],
      ["5100", "Office supplies", 1000, 1],
      [null, "No account yet", 1000, 2],
    ]);
    expect(all.totalCents).toBe(4525);
    expect(all.view).toBe("mine");
    expect(all.mileage).toBeNull();
    // Every line starts closed.
    expect(all.open).toBeNull();

    const open = (await spending(sam, "5200")).open;
    expect(open).toMatchObject({ view: "mine", totalCents: 2525 });
    expect(open).toHaveProperty("receipts", [
      { id: whole, vendor: "Corner Shop", date: "2027-01-31", cents: 525, splitOfCents: null },
      { id: split, vendor: "Maple Diner", date: "2027-01-03", cents: 2000, splitOfCents: 3000 },
    ]);

    const none = (await spending(sam, "none")).open;
    expect(none).toMatchObject({ view: "mine", totalCents: 1000 });
    expect(none).not.toHaveProperty("people");
  });

  it("matches a category by account number, under the period year's names", async () => {
    await receipt(sam, "2026-12-10", 100, [["2026/5200", 100]]);
    await receipt(sam, "2027-01-02", 200, [["2027/5200", 200]]);
    await receipt(sam, "2027-01-03", 50, [["2026/5200", 50]]); // filed before the new chart was imported
    await receipt(lee, "2026-12-11", 900, [["2026/5200", 900]]);
    expect(rows(await spending(sam))).toEqual([["5200", "Youth ministry", 250, 2]]);
    expect(rows(await spending(sam, undefined, undefined, "last_month"))).toEqual([["5200", "Youth (old name)", 100, 1]]);
    expect((await spending(sam, "5200", "everyone", "last_year")).open).toMatchObject({ totalCents: 1000, yoursCents: 100 });
    expect((await spending(sam, "5200", "everyone", "this_year")).open).toMatchObject({ totalCents: 250, yoursCents: 250 });
  });
});

describe("everyone, without finance access", () => {
  beforeEach(async () => {
    await receipt(sam, "2027-01-03", 2000, [["2027/5200", 2000]]);
    await receipt(lee, "2027-01-04", 5000, [["2027/5200", 4000], ["2027/5300", 1000]], { vendor: "Lee's Secret Shop" });
    await receipt(lee, "2027-01-05", 600, []);
    await receipt(lee, "2027-01-06", 123456, [["2027/5200", 123456]], { draft: true });
    await receipt(sam, "2026-12-06", 10, [["2026/5100", 10]]);
  });

  it("is a total and yours, and nothing else at all", async () => {
    const data = await spending(sam, "5200", "everyone");
    expect(data.open).toStrictEqual({ view: "everyone", key: "5200", number: "5200", name: "Youth ministry", totalCents: 6000, yoursCents: 2000 });
    expect(data).toStrictEqual({
      finance: false,
      view: "everyone",
      totalCents: 6000,
      categories: [{ key: "5200", number: "5200", name: "Youth ministry", cents: 6000, mineCents: 2000, receipts: 1 }],
      mileage: null,
      open: data.open,
    });
    expect(JSON.stringify(data)).not.toContain("Lee");
    // Mine is the same sum of one's own.
    const mine = await spending(sam, "5200", "mine");
    expect(mine.totalCents).toBe(2000);
    expect(mine.open).toMatchObject({ totalCents: 2000 });
  });

  it("totals exactly the lines shown: no category one has not spent in, no names, no mileage, no receipts with no account", async () => {
    await rate();
    await trip(sam, "2027-01-07", 1000);
    await trip(lee, "2027-01-08", 3000);
    await receipt(sam, "2027-01-09", 300, [["2027/5100", 300]]);
    await receipt(sam, "2027-01-10", 100); // no account, one's own
    await receipt(lee, "2027-01-11", 900, [["2027/5100", 900]]);

    const data = await spending(sam, undefined, "everyone");
    expect(data.categories.map((c) => [c.number, c.cents, c.mineCents, c.receipts])).toEqual([
      ["5200", 6000, 2000, 1],
      ["5100", 1200, 300, 1],
    ]);
    expect(data.mileage).toBeNull();
    expect(data.totalCents).toBe(data.categories.reduce((sum, c) => sum + c.cents, 0));
    expect(data.totalCents).toBe(7200);
    expect(data.open).toBeNull();
    expect(JSON.stringify(data)).not.toMatch(/Lee|Other|Hospitality|5300|No account/);

    // Mine still has all of one's own.
    const mine = await spending(sam);
    expect(mine.totalCents).toBe(2000 + 300 + 100 + 500);
    expect(mine.categories.map((c) => c.key)).toEqual(["5200", "5100", "none"]);
    expect(mine.mileage).toMatchObject({ trips: 1, cents: 500, yoursCents: 500 });
  });

  it("shows no more when the address is edited by hand", async () => {
    await rate();
    await trip(lee, "2027-01-08", 3000);
    const list = await spending(sam, undefined, "everyone");
    // Someone else's, one spent in only in another period, one that does not exist, a bad key, and the own-only lines.
    for (const key of ["5300", "5100", "9999", "5200 or 1=1", "mileage", "none"]) {
      expect(await spending(sam, key, "everyone"), key).toStrictEqual(list);
    }
    const missing = await spending(sam, "9999");
    for (const key of ["5300", "5100", "5200 or 1=1", "mileage", "none"]) {
      expect(await spending(sam, key), key).toStrictEqual(missing);
      expect(await spending(sam, key, "mine"), key).toStrictEqual(missing);
    }
    expect(missing.open).toBeNull();
    expect(JSON.stringify([list, missing])).not.toMatch(/Lee|5300|1500/);
  });

  it("does not offer receipts with no account to Everyone", async () => {
    await receipt(sam, "2027-01-08", 100);
    expect((await spending(sam, "none", "everyone")).open).toBeNull();
    expect((await spending(sam, "none")).open).toMatchObject({ view: "mine", totalCents: 100 });
  });

  it("stops when finance access has been switched off, whatever the request still says", async () => {
    await ownerDb().execute(sql`UPDATE "user" SET finance_access = false WHERE id = ${fin.userId}`);
    const data = await spending(fin, "5200", "everyone");
    expect(data).toMatchObject({ finance: false, open: null, categories: [], totalCents: 0 });
  });
});

describe("with finance access", () => {
  it("sees every category, and totals by person without receipts", async () => {
    await receipt(sam, "2027-01-03", 2000, [["2027/5200", 2000]]);
    await receipt(lee, "2027-01-04", 5000, [["2027/5200", 4000], ["2027/5300", 1000]]);
    await receipt(lee, "2027-01-05", 600); // no account: nobody else's business, finance too
    await receipt(fin, "2027-01-06", 100, [["2027/5100", 100]]);

    const data = await spending(fin);
    expect(data.finance).toBe(true);
    expect(rows(data)).toEqual([["5100", "Office supplies", 100, 1]]);
    expect(data.totalCents).toBe(100);

    const all = await spending(fin, undefined, "everyone");
    expect(all.categories.map((c) => [c.number, c.cents, c.mineCents])).toEqual([
      ["5200", 6000, 0],
      ["5300", 1000, 0],
      ["5100", 100, 100],
    ]);
    expect(all.totalCents).toBe(7100);
    // Another's category opens on Everyone.
    expect((await spending(fin, "5200")).open).toStrictEqual({
      view: "everyone",
      key: "5200",
      number: "5200",
      name: "Youth ministry",
      totalCents: 6000,
      yoursCents: 0,
      people: [
        { name: "Lee Other", cents: 4000 },
        { name: "Sam Staff", cents: 2000 },
      ],
    });
    // Under Mine it is not there.
    expect((await spending(fin, "5200", "mine")).open).toBeNull();
    expect((await spending(fin, "none")).open).toBeNull();
    expect((await spending(fin, "none", "everyone")).open).toBeNull();
  });
});

describe("mileage", () => {
  beforeEach(async () => {
    await rate();
    await trip(sam, "2027-01-03", 1000); // $5.00
    await trip(sam, "2026-12-30", 400);
    await trip(lee, "2027-01-04", 3000); // $15.00
  });

  it("is one's own line, under Mine only", async () => {
    const data = await spending(sam, "mileage");
    expect(data.mileage).toEqual({ trips: 1, totalMilesX100: 1000, unrated: 0, cents: 500, yoursCents: 500 });
    expect(data.totalCents).toBe(500);
    expect(data.open).toBeNull();
    expect(await spending(sam, "mileage", "everyone")).toMatchObject({ mileage: null, totalCents: 0, open: null });
  });

  it("is everyone's for finance access, by person", async () => {
    expect(await spending(fin)).toMatchObject({ mileage: null, totalCents: 0 });
    const data = await spending(fin, "mileage", "everyone");
    expect(data).toMatchObject({ totalCents: 2000, mileage: { cents: 2000, yoursCents: 0 } });
    expect(data.open).toMatchObject({
      view: "everyone",
      summary: { trips: 2, cents: 2000 },
      yoursCents: 0,
      people: [
        { name: "Lee Other", cents: 1500 },
        { name: "Sam Staff", cents: 500 },
      ],
    });
  });
});

describe("the module's setting", () => {
  it("closes the page's read too, and records reads without amounts or names", async () => {
    await receipt(sam, "2027-01-03", 4321, [["2027/5200", 4321]]);
    await spending(sam, "5200", "everyone");
    const events = (await auditEvents()).filter((e) => e.action === "receipt_spending.viewed");
    expect(events).toHaveLength(1);
    expect(JSON.stringify(events)).not.toMatch(/4321|43\.21|Maple|5200/);

    await giveReceiptsTo("nobody");
    await expect(getSpending(sam, { period: "this_month" }, NOW)).rejects.toBeInstanceOf(AccessRefusedError);
    await ownerDb().execute(sql`UPDATE "user" SET active = false WHERE id = ${sam.userId}`);
    await expect(getSpending(sam, { period: "this_month" }, NOW)).rejects.toBeInstanceOf(AccessRefusedError);
  });
});

describe("Home's card (story 19.6)", () => {
  const home = async (actor: UserActor) => (await getHomeSpending(actor, NOW))!;
  const own = (s: Spending) => [s.totalCents, rows(s), s.mileage];

  async function everyone() {
    await rate();
    await receipt(sam, "2027-01-02", 4000, [["2027/5200", 4000]]);
    await receipt(sam, "2027-01-03", 3000, [["2027/5100", 3000]]);
    await receipt(sam, "2027-01-04", 2000, [["2027/5300", 2000]]);
    await receipt(sam, "2027-01-05", 500);
    await trip(sam, "2027-01-06", 200);
    await receipt(lee, "2027-01-07", 99999, [["2027/5200", 99999]], { vendor: "Lee's Only Shop" });
    await trip(lee, "2027-01-08", 50000);
    await receipt(fin, "2027-01-09", 111, [["2027/5100", 111]]);
  }

  it("agrees with the Spending page, for this month and this year", async () => {
    await everyone();
    for (const actor of [sam, lee, fin]) {
      const card = await home(actor);
      for (const [mine, period] of [[card.month, "this_month"], [card.year, "this_year"]] as const) {
        const page = await spending(actor, undefined, undefined, period);
        expect(mine.totalCents).toBe(page.totalCents);
        expect(rows(mine)).toEqual(rows(page));
      }
    }
  });

  it("is the person's own only, finance access or not", async () => {
    await everyone();
    const card = await home(fin);
    expect(card.month.totalCents).toBe(111);
    expect(card.month.view).toBe("mine");
    expect(card.month.finance).toBe(false);
    expect(card.month.mileage).toBeNull();
    expect(JSON.stringify(await home(sam))).not.toMatch(/99999|Lee/);
    expect(own((await home(sam)).month)).toEqual(own(await spending(sam)));
  });

  it("shows the three biggest lines and the rest together, which add up to the total", async () => {
    await everyone();
    const { month } = await home(sam);
    const lines = glance(month);
    expect(lines.map((l) => [l.label, l.cents, l.color])).toEqual([
      ["Youth ministry", 4000, 0],
      ["Office supplies", 3000, 1],
      ["Hospitality", 2000, 2],
      ["Everything else", 600, "other"],
    ]);
    expect(lines.reduce((s, l) => s + l.cents, 0)).toBe(month.totalCents);
  });

  it("is empty for a month with nothing, and keeps the year", async () => {
    await receipt(sam, "2027-03-01", 250, [["2027/5200", 250]]);
    const card = await home(sam);
    expect(card.month).toMatchObject({ totalCents: 0, categories: [] });
    expect(card.year.totalCents).toBe(250);
    expect(glance(card.month)).toEqual([]);
  });

  it("is nothing while Receipts is closed to the person", async () => {
    await giveReceiptsTo("nobody");
    await expect(getHomeSpending(sam, NOW)).rejects.toBeInstanceOf(AccessRefusedError);
  });
});
