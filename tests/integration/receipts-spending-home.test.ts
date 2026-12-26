// The module's setting and Home's card.

import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { glance } from "@/app/(staff)/receipts/home-spending";
import { AccessRefusedError, type UserActor } from "@/data/access";
import { getHomeSpending, getSpending, type Spending } from "@/data/access/receipts-spending";
import { auditEvents, giveReceiptsTo, ownerDb, textOf } from "./helpers";
import { NOW, sam, lee, fin, receipt, trip, rate, spending, rows, setUpFile } from "./receipts-spending-setup";

setUpFile();

describe("the module's setting", () => {
  it("closes the page's read too, and records reads without amounts or names", async () => {
    await receipt(sam, "2027-01-03", 4321, [["2027/5200", 4321]]);
    await spending(sam, "5200", "everyone");
    const events = (await auditEvents()).filter((e) => e.action === "receipt_spending.viewed");
    expect(events).toHaveLength(1);
    expect(textOf(events)).not.toMatch(/4321|43\.21|Maple|5200/);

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
    expect(textOf(await home(sam))).not.toMatch(/99999|Lee/);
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
