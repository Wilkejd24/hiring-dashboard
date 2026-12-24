// Story 21.10: Receipts without Finance. While no active person has finance access, no page mentions finance or being
// paid back, and nothing in the data changes. Every person, shop, place and amount is made up.
import { eq, sql } from "drizzle-orm";
import { renderToReadableStream } from "react-dom/server.edge";
import { v7 as uuidv7 } from "uuid";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Home from "@/app/(staff)/(home)/page";
import GettingStartedPage from "@/app/(staff)/getting-started/page";
import CheckPage from "@/app/(staff)/receipts/(mine)/check/[id]/page";
import ReceiptsPage from "@/app/(staff)/receipts/(mine)/page";
import HandInPage from "@/app/(staff)/receipts/hand-in/page";
import TripPage from "@/app/(staff)/receipts/mileage/[id]/page";
import MileagePage from "@/app/(staff)/receipts/mileage/page";
import PracticePage from "@/app/(staff)/receipts/practice/[step]/page";
import SpendingPage from "@/app/(staff)/receipts/spending/page";
import MileageRatePage from "@/app/(staff)/settings/receipts/mileage/page";
import type { UserActor } from "@/src/access";
import { saveProgress } from "@/src/access/getting-started";
import { financeInUseTx, getReceiptsNow } from "@/src/access/receipts-finance";
import { getMyExport, handIn, markPaidBack, takeBack } from "@/src/access/receipts-hand-in";
import { getHomeSpending } from "@/src/access/receipts-spending";
import { addAccount, addChartYear, saveMileageRate, setReceiptsOpenTo } from "@/src/access/receipts-setup";
import { setFinanceAccess } from "@/src/access/users";
import { user } from "@/src/core/schema";
import { receipt, receiptSplit, receiptTrip } from "@/src/receipts/schema";
import { sheetRows } from "@/src/receipts/spreadsheet";
import { actorFor, addUser, ownerDb, resetDatabase, signIn } from "./helpers";

const request = vi.hoisted(() => ({ cookie: "" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: request.cookie }),
  cookies: async () => ({ get: () => undefined, set: () => undefined }),
}));
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ push() {}, refresh() {} }), usePathname: () => "/" }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));

let admin: UserActor, sam: UserActor, fin: UserActor;
let ids: { handedIn: string; paid: string; trip: string };
let handInId: string;

const unwrap = <T>(result: { ok: true; data: T } | { ok: false; error: { message: string } }): T => {
  if (!result.ok) throw new Error(result.error.message);
  return result.data;
};
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date());
let account: string;

async function addReceipt(vendor: string, cents: number) {
  const id = uuidv7();
  await ownerDb().insert(receipt).values({ id, ownerId: sam.userId, date: today, totalCents: cents, vendor, paidBy: "own", draft: false });
  await ownerDb().insert(receiptSplit).values({ id: uuidv7(), receiptId: id, accountId: account, amountCents: cents, position: 0 });
  return id;
}

beforeEach(async () => {
  await resetDatabase();
  admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  sam = actorFor(await addUser({ email: "sam@example.org", name: "Sam Staff", appRole: "staff" }));
  const money = await addUser({ email: "fin@example.org", name: "Fin Money", appRole: "staff" });
  unwrap(await setFinanceAccess(admin, money.id, true));
  fin = actorFor({ ...money, financeAccess: true });
  unwrap(await setReceiptsOpenTo(admin, "everyone"));
  unwrap(await addChartYear(admin, { year: Number(today.slice(0, 4)), copyFrom: null }));
  account = unwrap(await addAccount(admin, { year: Number(today.slice(0, 4)), number: "5120", name: "Office supplies", group: "" })).accountId;
  unwrap(await saveMileageRate(admin, null, { rate: "0.70", from: "2020-01-01", to: "" }));

  // One paid back with a trip, one handed in and waiting, and one still to hand in.
  const paid = await addReceipt("Paper Lantern Supply", 4210);
  const trip = uuidv7();
  await ownerDb().insert(receiptTrip).values({ id: trip, ownerId: sam.userId, date: today, miles: 500, roundTrip: true, purpose: "Camp visit", fromLabel: "Church", toLabel: "Lakeside Camp" });
  const done = unwrap(await handIn(sam, { receiptIds: [paid], tripIds: [trip], totalCents: 4910 }));
  unwrap(await markPaidBack(fin, done.handInId));
  const handedIn = await addReceipt("Maple Diner", 1000);
  handInId = unwrap(await handIn(sam, { receiptIds: [handedIn], tripIds: [], totalCents: 1000 })).handInId;
  await addReceipt("Corner Hardware", 2999);
  ids = { paid, trip, handedIn };
  // So that the step about handing in is the one Home offers.
  for (const step of ["phone", "receipt", "trip"]) await saveProgress(sam, step);
});

async function html(page: Promise<React.ReactNode> | React.ReactNode): Promise<string> {
  const stream = await renderToReadableStream(await page);
  await stream.allReady;
  return (await new Response(stream).text()).replaceAll("<!-- -->", "");
}

// "Pay me back" stays: it says whose money bought it, not what Finance did.
const FORBIDDEN = /financ|paid back|you’re paid|waiting to be paid/i;

/** Every page of a staff member's that says anything about Receipts. */
async function pages() {
  request.cookie = await signIn("sam@example.org");
  return {
    home: await html(Home()),
    receipts: await html(ReceiptsPage()),
    check: await html(CheckPage({ params: Promise.resolve({ id: ids.paid }) })),
    handIn: await html(HandInPage()),
    mileage: await html(MileagePage({ searchParams: Promise.resolve({ report: "1" }) })),
    trip: await html(TripPage({ params: Promise.resolve({ id: ids.trip }) })),
    spending: await html(SpendingPage({ searchParams: Promise.resolve({}) })),
    gettingStarted: await html(GettingStartedPage()),
    practice: await html(PracticePage({ params: Promise.resolve({ step: "hand-in" }) })),
  };
}

const rows = async () => ({
  receipts: await ownerDb().select({ id: receipt.id, state: receipt.state }).from(receipt).orderBy(receipt.id),
  trips: await ownerDb().select({ id: receiptTrip.id, state: receiptTrip.state }).from(receiptTrip),
});

describe("whether Finance is in use", () => {
  it("is so only while someone active has finance access", async () => {
    expect(await financeInUseTx(ownerDb())).toBe(true);
    expect(await getReceiptsNow()).toEqual({ openTo: "everyone", financeInUse: true });
    await ownerDb().update(user).set({ active: false }).where(eq(user.id, fin.userId));
    expect(await financeInUseTx(ownerDb())).toBe(false);
    await ownerDb().update(user).set({ active: true, financeAccess: false }).where(eq(user.id, fin.userId));
    expect(await getReceiptsNow()).toEqual({ openTo: "everyone", financeInUse: false });
    await ownerDb().execute(sql`DELETE FROM receipt_settings`);
    expect(await getReceiptsNow()).toEqual({ openTo: "nobody", financeInUse: false });
  });
});

describe("the pages", () => {
  it("say nothing about finance or being paid back while it is not in use, change no data, and get it all back", async () => {
    const before = await rows();
    const withFinance = await pages();
    expect(withFinance.home).toContain("waiting to be paid back to you");
    expect(withFinance.home).toContain("So you’re paid back");
    expect(withFinance.receipts).toContain("Paid back");
    expect(withFinance.handIn).toContain("Handed in, waiting for finance");
    expect(withFinance.trip).toContain("Paid back");
    expect(withFinance.mileage).toContain("Paid back");

    unwrap(await setFinanceAccess(admin, fin.userId, false));
    const without = await pages();
    for (const [name, page] of Object.entries(without)) expect(page, name).not.toMatch(FORBIDDEN);
    expect(without.receipts).toContain("Handed in");
    expect(without.handIn).toContain("Pay me back $29.99");
    expect(without.mileage).toContain("Handed in");
    expect(without.trip).toContain("Handed in");
    expect(without.gettingStarted).toContain("So they’re all in one place");
    expect(await rows()).toEqual(before);

    unwrap(await setFinanceAccess(admin, fin.userId, true));
    const again = await pages();
    expect(again.home).toContain("waiting to be paid back to you");
    expect(again.trip).toContain("Paid back");
  });

  it("drop the words from the mileage rate's line and from one's own downloads", async () => {
    request.cookie = await signIn("admin@example.org");
    expect(await html(MileageRatePage())).toContain("is paid back at");
    unwrap(await setFinanceAccess(admin, fin.userId, false));
    request.cookie = await signIn("admin@example.org");
    expect(await html(MileageRatePage())).not.toMatch(FORBIDDEN);

    const [finished] = (await ownerDb().execute<{ id: string }>(sql`SELECT id FROM receipt_hand_in WHERE state = 'finished'`)).rows;
    for (const id of [handInId, finished!.id]) {
      const data = (await getMyExport(sam, { handInId: id }))!;
      expect(data.groups[0]!.state).toBe("Handed in");
      expect(JSON.stringify(sheetRows(data.groups))).not.toMatch(FORBIDDEN);
    }
  });

  it("count a finished hand-in's money once in Spending, as before", async () => {
    const before = await getHomeSpending(sam);
    unwrap(await setFinanceAccess(admin, fin.userId, false));
    expect((await getHomeSpending(sam))!.year.totalCents).toBe(before!.year.totalCents);
    expect(before!.year.totalCents).toBe(4210 + 1000 + 2999 + 700);
  });

  it("refuse an undo of what was worked on without naming finance", async () => {
    const worked = async () => {
      const [row] = (await ownerDb().execute<{ id: string }>(sql`SELECT id FROM receipt_hand_in WHERE state = 'finished'`)).rows;
      const result = await takeBack(sam, row!.id);
      return result.ok ? "" : result.error.message;
    };
    expect(await worked()).toBe("Finance has already worked on this, so it can't be undone.");
    unwrap(await setFinanceAccess(admin, fin.userId, false));
    expect(await worked()).toBe("This has already been worked on, so it can't be undone.");
  });
});
