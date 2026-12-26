// Shared setup for the receipt access tests.

// Story 21.1: finance access, who the module is open to, the chart of accounts, mileage rates and the two ways into
// receipts. Every person, account and amount is made up.

import { sql } from "drizzle-orm";
import { beforeEach } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { type UserActor } from "@/data/access";
import { addChartYear, applyImport, getChurchSetup, getMileageSetup, getReceiptAccounts, previewImport, type ImportMode } from "@/data/access/receipts-setup";
import { actorFor, addUser, giveReceiptsTo, type OpenTo, ownerDb, resetDatabase, setFinance } from "./helpers";

export let admin: UserActor, hm: UserActor, interviewer: UserActor, staff: UserActor, other: UserActor;

/** The actor as the next request would build it. */
export const fresh = async (actor: UserActor): Promise<UserActor> => {
  const row = await ownerDb().execute(sql`SELECT finance_access, receipts_level FROM "user" WHERE id = ${actor.userId}`);
  return { ...actor, financeAccess: row.rows[0].finance_access === true, receiptsLevel: row.rows[0].receipts_level as UserActor["receiptsLevel"] };
};

export const financeOn = async (actor: UserActor) => {
  await setFinance(actor.userId, true);
  return fresh(actor);
};

export const open = (to: OpenTo) => giveReceiptsTo(to);

export const unwrap = <T>(result: { ok: true; data: T } | { ok: false; error: { message: string } }): T => {
  if (!result.ok) throw new Error(result.error.message);
  return result.data;
};

/** A receipt and a trip handed in, and one of each still with the person. */
export async function seed(owner: UserActor) {
  const ids = { handedIn: uuidv7(), mine: uuidv7(), trip: uuidv7(), myTrip: uuidv7(), handIn: uuidv7() };
  const db = ownerDb();
  for (const [id, state] of [[ids.handedIn, "handed_in"], [ids.mine, "to_hand_in"]]) {
    await db.execute(sql`INSERT INTO receipt (id, owner_id, vendor, total_cents, state) VALUES (${id}, ${owner.userId}, 'Sample Shop', 1234, ${state})`);
  }
  for (const [id, state] of [[ids.trip, "handed_in"], [ids.myTrip, "to_hand_in"]]) {
    await db.execute(sql`INSERT INTO receipt_trip (id, owner_id, date, miles_hundredths, state) VALUES (${id}, ${owner.userId}, '2027-01-05', 1000, ${state})`);
  }
  await db.execute(sql`INSERT INTO receipt_hand_in (id, owner_id) VALUES (${ids.handIn}, ${owner.userId})`);
  await db.execute(sql`INSERT INTO receipt_hand_in_item (id, hand_in_id, owner_id, receipt_id) VALUES (${uuidv7()}, ${ids.handIn}, ${owner.userId}, ${ids.handedIn})`);
  await db.execute(sql`INSERT INTO receipt_hand_in_item (id, hand_in_id, owner_id, trip_id) VALUES (${uuidv7()}, ${ids.handIn}, ${owner.userId}, ${ids.trip})`);
  return ids;
}

export const chart = (...lines: [string, string][]) => `Expenses,,\n${lines.map(([n, name]) => `${n},,${name}`).join("\n")}\n`;

export async function importList(year: number, text: string, mode: ImportMode = "replace", confirmRetire = false) {
  const seen = unwrap(await previewImport(admin, { year, mode, text }));
  return applyImport(admin, { year, mode, text, expected: seen.fingerprint, confirmRetire });
}

export const setup = async (year?: number) => ({ ...(await getReceiptAccounts(admin, year)), ...(await getMileageSetup(admin)), church: await getChurchSetup(admin) });

export const inYear = async (year: number) => Object.fromEntries((await setup(year)).accounts.map((a) => [a.number, a]));

export const addYear = async (year: number, copyFrom: number | null = null) => unwrap(await addChartYear(admin, { year, copyFrom }));

export function setUpFile() {
  beforeEach(async () => {
    await resetDatabase();
    admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
    hm = actorFor(await addUser({ email: "hm@example.org", name: "Taylor Moss" }));
    interviewer = actorFor(await addUser({ email: "ira@example.org", name: "Ira Viewer", appRole: "interviewer" }));
    staff = actorFor(await addUser({ email: "sam@example.org", name: "Sam Staff", appRole: "staff" }));
    other = actorFor(await addUser({ email: "lee@example.org", name: "Lee Other", appRole: "staff" }));
  });
}
