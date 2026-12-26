// The Spending page: periods, who sees what and mileage.

import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { periodName, periodRange, toPeriod } from "@/data/receipts/spending";
import { ownerDb, textOf } from "./helpers";
import { sam, lee, fin, receipt, trip, rate, spending, rows, setUpFile } from "./receipts-spending-setup";

setUpFile();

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
    expect(textOf(data)).not.toMatch(/Lee|Other|Hospitality|5300|No account/);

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
    expect(textOf([list, missing])).not.toMatch(/Lee|5300|1500/);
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
