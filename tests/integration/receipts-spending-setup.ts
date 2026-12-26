// Shared setup for the spending tests.

// Story 21.5: spending by account. Above all: without finance access, "Everyone" is a total and nothing else, only for a
// category the person has spent in during the period. Every person, account and amount is made up.

import { sql } from "drizzle-orm";
import { beforeEach } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { type UserActor } from "@/data/access";
import { getSpending, type Spending } from "@/data/access/receipts-spending";
import { addAccount, addChartYear } from "@/data/access/receipts-setup";
import { type SpendingPeriod } from "@/data/receipts/spending";
import { actorFor, addUser, giveReceiptsTo, ownerDb, resetDatabase } from "./helpers";

export const NOW = new Date("2027-01-15T18:00:00Z");

export let admin: UserActor, sam: UserActor, lee: UserActor, fin: UserActor;

export let account: Record<string, string>;

export const unwrap = <T>(r: { ok: true; data: T } | { ok: false; error: { message: string } }): T => {
  if (!r.ok) throw new Error(r.error.message);
  return r.data;
};

/** A saved receipt, straight into the tables. `splits` are [account key or null, cents]; none means not split. */
export async function receipt(owner: UserActor, date: string | null, total: number, splits: [string | null, number][] = [], extra: { draft?: boolean; vendor?: string } = {}) {
  const id = uuidv7();
  await ownerDb().execute(
    sql`INSERT INTO receipt (id, owner_id, date, total_cents, vendor, draft) VALUES (${id}, ${owner.userId}, ${date}, ${total}, ${extra.vendor ?? "Maple Diner"}, ${extra.draft ?? false})`,
  );
  for (const [position, [key, cents]] of splits.entries()) {
    await ownerDb().execute(sql`INSERT INTO receipt_split (id, receipt_id, account_id, amount_cents, position) VALUES (${uuidv7()}, ${id}, ${key ? account[key]! : null}, ${cents}, ${position})`);
  }
  return id;
}

export const trip = (owner: UserActor, date: string, miles: number) =>
  ownerDb().execute(sql`INSERT INTO receipt_trip (id, owner_id, date, miles_hundredths) VALUES (${uuidv7()}, ${owner.userId}, ${date}, ${miles})`);

export const rate = () => ownerDb().execute(sql`INSERT INTO receipt_mileage_rate (id, starts_on, rate_ten_thousandths) VALUES (${uuidv7()}, '2020-01-01', 5000)`);

export const spending = async (actor: UserActor, category?: string, view?: "mine" | "everyone", period: SpendingPeriod = "this_month"): Promise<Spending> =>
  (await getSpending(actor, { period, category, view }, NOW))!;

export const rows = (s: Spending) => s.categories.map((c) => [c.number, c.name, c.mineCents, c.receipts]);

export function setUpFile() {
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
}
