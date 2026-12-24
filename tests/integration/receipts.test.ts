// Story 21.1: finance access, who the module is open to, the chart of accounts, mileage rates and the two ways into
// receipts. Every person, account and amount is made up.
import { isValidElement } from "react";
import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { AccessRefusedError, type UserActor } from "@/src/access";
import { getHandedInReceipt, getHandedInTrip, getMyReceipt, getMyTrip, listHandedInReceipts, listHandedInTrips, listMyReceipts, listMyTrips } from "@/src/access/receipts";
import {
  addAccount,
  addChartYear,
  applyImport,
  confirmMileageRate,
  CONFIRM_RETIRE,
  getChurchSetup,
  getMileageSetup,
  getReceiptAccounts,
  getReceiptsAccess,
  isRateCheckDue,
  PREVIEW_STALE,
  previewImport,
  renameAccount,
  saveMileageRate,
  setAccountRetired,
  setRateCheckMonths,
  setReceiptsOpenTo,
  type ImportMode,
} from "@/src/access/receipts-setup";
import { listUsers, setFinanceAccess } from "@/src/access/users";
import { staffSessionFrom } from "@/src/identity/session";
import { can, receiptsOpenFor, type AppRole } from "@/src/identity/permissions";
import { receiptsOpenTo } from "@/src/receipts/model";
import { modulesFor } from "@/app/(staff)/modules";
import { settingsFor } from "@/app/(staff)/settings/list";
import { actorFor, addUser, auditEvents, ownerDb, resetDatabase, signIn } from "./helpers";

const request = vi.hoisted(() => ({ cookie: "" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: request.cookie }),
  cookies: async () => ({ get: () => undefined, set: () => undefined }),
}));

let admin: UserActor, hm: UserActor, interviewer: UserActor, staff: UserActor, other: UserActor;

beforeEach(async () => {
  await resetDatabase();
  admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  hm = actorFor(await addUser({ email: "hm@example.org", name: "Taylor Moss" }));
  interviewer = actorFor(await addUser({ email: "ira@example.org", name: "Ira Viewer", appRole: "interviewer" }));
  staff = actorFor(await addUser({ email: "sam@example.org", name: "Sam Staff", appRole: "staff" }));
  other = actorFor(await addUser({ email: "lee@example.org", name: "Lee Other", appRole: "staff" }));
});

/** The actor as the next request would build it. */
const fresh = async (actor: UserActor): Promise<UserActor> => {
  const row = await ownerDb().execute(sql`SELECT finance_access FROM "user" WHERE id = ${actor.userId}`);
  return { ...actor, financeAccess: row.rows[0].finance_access === true };
};
const financeOn = async (actor: UserActor) => {
  const result = await setFinanceAccess(admin, actor.userId, true);
  if (!result.ok) throw new Error(result.error.message);
  return fresh(actor);
};
const open = async (to: string) => expect(await setReceiptsOpenTo(admin, to)).toMatchObject({ ok: true });
const unwrap = <T>(result: { ok: true; data: T } | { ok: false; error: { message: string } }): T => {
  if (!result.ok) throw new Error(result.error.message);
  return result.data;
};

describe("finance access", () => {
  it("is off for everyone, and no role brings it", async () => {
    expect(unwrapUsers(await listUsers(admin))).toEqual([false, false, false, false, false]);
    for (const role of ["admin", "hiring_manager", "interviewer", "staff"] as AppRole[]) {
      expect(can(role, "receipts.finance"), role).toBe(false);
      expect(can({ appRole: role, financeAccess: false }, "receipts.finance"), role).toBe(false);
      expect(can({ appRole: role, financeAccess: true }, "receipts.finance"), role).toBe(true);
      expect(can({ appRole: role, financeAccess: true }, "receipts.set_up"), role).toBe(true);
      expect(can(role, "receipts.set_up"), role).toBe(role === "admin");
      expect(can({ appRole: role, financeAccess: true }, "receipts.move"), role).toBe(role === "admin");
    }
    // The switch gives nothing else.
    expect(can({ appRole: "staff", financeAccess: true }, "candidate.view")).toBe(false);
    expect(can({ appRole: "staff", financeAccess: true }, "user.manage")).toBe(false);
    for (const actor of [admin, hm, interviewer, staff]) {
      await expect(listHandedInReceipts(actor)).rejects.toBeInstanceOf(AccessRefusedError);
      await expect(listHandedInTrips(actor)).rejects.toBeInstanceOf(AccessRefusedError);
    }
  });

  const unwrapUsers = (users: { financeAccess: boolean }[]) => users.map((u) => u.financeAccess);

  it("is switched only by whoever manages users, an admin's own included, and each switch is recorded", async () => {
    for (const actor of [hm, interviewer, staff]) {
      expect(await setFinanceAccess(actor, actor.userId, true)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    }
    expect(await setFinanceAccess(admin, admin.userId, "yes")).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    expect(unwrap(await setFinanceAccess(admin, admin.userId, true)).financeAccess).toBe(true);
    expect(unwrap(await setFinanceAccess(admin, admin.userId, true)).financeAccess).toBe(true);
    expect(unwrap(await setFinanceAccess(admin, admin.userId, false)).financeAccess).toBe(false);
    const events = (await auditEvents()).filter((e) => e.action.startsWith("user.finance") && e.outcome === "allowed");
    expect(events.map((e) => [e.action, e.recordId, e.details])).toEqual([
      ["user.finance_access_on", admin.userId, { from: { financeAccess: false }, to: { financeAccess: true } }],
      ["user.finance_access_off", admin.userId, { from: { financeAccess: true }, to: { financeAccess: false } }],
    ]);
  });

  it("switched off, works at once within a session", async () => {
    request.cookie = await signIn("sam@example.org");
    const session = async () => (await staffSessionFrom(new Headers({ cookie: request.cookie })))!;
    expect((await session()).financeAccess).toBe(false);
    await open("everyone");
    const on = await financeOn(staff);
    expect((await session()).financeAccess).toBe(true);
    expect(await listHandedInReceipts(on)).toEqual([]);
    expect(await setFinanceAccess(admin, staff.userId, false)).toMatchObject({ ok: true });
    expect((await session()).financeAccess).toBe(false);
    // Even an actor built before the switch was flipped is refused: the row is read again.
    await expect(listHandedInReceipts(on)).rejects.toBeInstanceOf(AccessRefusedError);
    await expect(getReceiptsAccess(await fresh(staff))).rejects.toBeInstanceOf(AccessRefusedError);
  });

  it("brings its settings, and nothing of hiring", async () => {
    const on = await financeOn(staff);
    expect([...new Set(settingsFor(on).map((t) => t.group))]).toEqual(["receipts"]);
    expect(settingsFor(await fresh(other))).toEqual([]);
    expect(settingsFor(hm).map((t) => t.group)).not.toContain("receipts");
    expect(await getReceiptsAccess(on)).toBe("nobody");
  });
});

describe("who the module is open to", () => {
  const page = async (email: string) => {
    request.cookie = await signIn(email);
    const { default: ReceiptsPage } = await import("@/app/(staff)/receipts/(mine)/page");
    return ReceiptsPage();
  };
  const PEOPLE = [
    ["admin@example.org", "admin"],
    ["hm@example.org", "hiring_manager"],
    ["ira@example.org", "interviewer"],
    ["sam@example.org", "staff"],
  ] as const;

  it("starts at nobody; the page does not exist for those it is closed to", async () => {
    for (const openTo of receiptsOpenTo) {
      if (openTo !== "nobody") await open(openTo);
      for (const [email, role] of PEOPLE) {
        const shown = openTo === "everyone" || (openTo === "admins" && role === "admin");
        expect(receiptsOpenFor(openTo, role), `${openTo} ${role}`).toBe(shown);
        expect(modulesFor(role, openTo).some((m) => m.key === "receipts"), `${openTo} ${role}`).toBe(shown);
        if (shown) expect(isValidElement(await page(email))).toBe(true);
        else await expect(page(email), `${openTo} ${role}`).rejects.toMatchObject({ digest: expect.stringContaining("404") });
      }
    }
  });

  it("closed, shows no records either", async () => {
    const finance = await financeOn(hm);
    const ids = await seed(staff);
    expect(await listMyReceipts(staff)).toEqual([]);
    expect(await getMyReceipt(staff, ids.handedIn)).toBeNull();
    expect(await listHandedInReceipts(finance)).toEqual([]);
    await open("admins");
    expect(await listMyReceipts(staff)).toEqual([]);
    await open("everyone");
    expect(await listMyReceipts(staff)).toHaveLength(2);
  });

  it("is changed only by those who set it up, and recorded", async () => {
    expect(await setReceiptsOpenTo(hm, "everyone")).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await setReceiptsOpenTo(admin, "somebody")).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    await open("admins");
    const [event] = (await auditEvents()).filter((e) => e.action === "receipt_setup.opened" && e.outcome === "allowed");
    expect(event.details).toEqual({ from: "nobody", to: "admins" });
  });
});

/** A receipt and a trip handed in, and one of each still with the person. */
async function seed(owner: UserActor) {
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

describe("a person's receipts are theirs", () => {
  it("reaches a record two ways: one's own, and handed in for finance", async () => {
    await open("everyone");
    const ids = await seed(staff);
    expect((await listMyReceipts(staff)).map((r) => r.id).sort()).toEqual([ids.handedIn, ids.mine].sort());
    expect(await listMyTrips(staff)).toHaveLength(2);
    expect((await getMyTrip(staff, ids.myTrip))?.id).toBe(ids.myTrip);
    // Nobody else, whatever their hiring role.
    for (const actor of [other, hm, interviewer, admin]) {
      expect(await listMyReceipts(actor)).toEqual([]);
      expect(await getMyReceipt(actor, ids.mine)).toBeNull();
      expect(await getMyTrip(actor, ids.myTrip)).toBeNull();
      await expect(getHandedInReceipt(actor, ids.handedIn)).rejects.toBeInstanceOf(AccessRefusedError);
      await expect(getHandedInTrip(actor, ids.trip)).rejects.toBeInstanceOf(AccessRefusedError);
    }
    const finance = await financeOn(other);
    expect((await listHandedInReceipts(finance)).map((r) => r.id)).toEqual([ids.handedIn]);
    expect((await listHandedInTrips(finance)).map((t) => t.id)).toEqual([ids.trip]);
    expect(await getHandedInReceipt(finance, ids.mine)).toBeNull();
    expect(await getHandedInTrip(finance, ids.myTrip)).toBeNull();
    // Finance access is not a way into "one's own".
    expect(await getMyReceipt(finance, ids.mine)).toBeNull();
    // Taken back, finance no longer sees it.
    await ownerDb().execute(sql`UPDATE receipt_hand_in SET state = 'taken_back'`);
    expect(await getHandedInReceipt(finance, ids.handedIn)).toBeNull();
    const events = (await auditEvents()).filter((e) => e.action.startsWith("receipt"));
    expect(JSON.stringify(events.map((e) => e.details))).not.toMatch(/Sample|1234/);
  });

  it("is held by one hand-in at a time, and only by its owner's", async () => {
    const ids = await seed(staff);
    const db = ownerDb();
    const second = uuidv7();
    await db.execute(sql`INSERT INTO receipt_hand_in (id, owner_id) VALUES (${second}, ${staff.userId})`);
    const add = (handIn: string, owner: string, receiptId: string) =>
      db.execute(sql`INSERT INTO receipt_hand_in_item (id, hand_in_id, owner_id, receipt_id) VALUES (${uuidv7()}, ${handIn}, ${owner}, ${receiptId})`);
    await expect(add(second, staff.userId, ids.handedIn)).rejects.toThrow();
    await expect(add(second, other.userId, ids.mine)).rejects.toThrow();
    await db.execute(sql`UPDATE receipt_hand_in_item SET released_at = now() WHERE receipt_id = ${ids.handedIn}`);
    await add(second, staff.userId, ids.handedIn);
  });

  it("stays when the person is deactivated, and no person or applicant cascades to it", async () => {
    await seed(staff);
    await expect(ownerDb().execute(sql`DELETE FROM "user" WHERE id = ${staff.userId}`)).rejects.toThrow();
    const links = await ownerDb().execute(sql`
      SELECT conrelid::regclass::text AS t, confrelid::regclass::text AS ref, confdeltype AS action
      FROM pg_constraint WHERE contype = 'f' AND conrelid::regclass::text LIKE 'receipt%'`);
    for (const row of links.rows as { t: string; ref: string; action: string }[]) {
      expect(["person", "application"], row.t).not.toContain(row.ref);
      if (row.ref === '"user"') expect(row.action, row.t).toBe("a");
    }
  });
});

const chart = (...lines: [string, string][]) => `Expenses,,\n${lines.map(([n, name]) => `${n},,${name}`).join("\n")}\n`;

async function importList(year: number, text: string, mode: ImportMode = "replace", confirmRetire = false) {
  const seen = unwrap(await previewImport(admin, { year, mode, text }));
  return applyImport(admin, { year, mode, text, expected: seen.fingerprint, confirmRetire });
}
const setup = async (year?: number) => ({ ...(await getReceiptAccounts(admin, year)), ...(await getMileageSetup(admin)), openTo: await getReceiptsAccess(admin), church: await getChurchSetup(admin) });
const inYear = async (year: number) => Object.fromEntries((await setup(year)).accounts.map((a) => [a.number, a]));
const addYear = async (year: number, copyFrom: number | null = null) => unwrap(await addChartYear(admin, { year, copyFrom }));

describe("the chart of accounts", () => {
  it("adds, renames, retires and brings back, keeping numbers as text", async () => {
    await addYear(2027);
    const { accountId } = unwrap(await addAccount(admin, { year: 2027, number: "5050.1", name: "Paid time", group: "" }));
    unwrap(await addAccount(admin, { year: 2027, number: "420", name: "Supplies", group: "Office" }));
    expect(await addAccount(admin, { year: 2027, number: "5050.1", name: "Again", group: "" })).toMatchObject({ ok: false, error: { fields: { number: expect.stringContaining("already") } } });
    expect(await addAccount(admin, { year: 2027, number: "12a", name: "Bad", group: "" })).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    unwrap(await renameAccount(admin, accountId, { name: "Paid leave", group: "People" }));
    unwrap(await setAccountRetired(admin, accountId, true));
    expect((await setup(2027)).accounts.map((a) => [a.number, a.name, a.group, a.retired])).toEqual([
      ["420", "Supplies", "Office", false],
      ["5050.1", "Paid leave", "People", true],
    ]);
    unwrap(await setAccountRetired(admin, accountId, false));
    expect((await inYear(2027))["5050.1"].retired).toBe(false);
    expect(await renameAccount(admin, uuidv7(), { name: "x", group: "" })).toMatchObject({ ok: false, error: { code: "not_found" } });
    const events = (await auditEvents()).filter((e) => e.action.startsWith("receipt_"));
    expect(JSON.stringify(events.map((e) => e.details))).not.toMatch(/Paid|Supplies|Office|People|5050/);
  });

  it("starts a year empty or from another year's accounts in use", async () => {
    await addYear(2026);
    expect((await setup()).years).toEqual([{ year: 2026, total: 0, active: 0 }]);
    expect(await addChartYear(admin, { year: 2027, copyFrom: 2026 })).toMatchObject({ ok: false, error: { fields: { copyFrom: expect.any(String) } } });
    unwrap(await importList(2026, chart(["5000", "People"], ["5100", "Rooms"])));
    unwrap(await setAccountRetired(admin, (await inYear(2026))["5100"].id, true));
    expect((await addYear(2027, 2026)).copied).toBe(1);
    expect(await addChartYear(admin, { year: 2027, copyFrom: null })).toMatchObject({ ok: false, error: { fields: { year: expect.any(String) } } });
    expect((await setup(2027)).accounts.map((a) => a.number)).toEqual(["5000"]);
  });

  it("keeps an account's group when the list gives none, and previews a change of group", async () => {
    await addYear(2027);
    unwrap(await addAccount(admin, { year: 2027, number: "5420", name: "Supplies", group: "Office" }));
    const flat = "5420,,Supplies\n"; // no heading
    expect(unwrap(await previewImport(admin, { year: 2027, mode: "replace", text: flat })).regrouped).toEqual([]);
    unwrap(await importList(2027, flat, "replace"));
    expect((await inYear(2027))["5420"].group).toBe("Office");
    const moved = `Ministry\n${flat}`;
    expect(unwrap(await previewImport(admin, { year: 2027, mode: "replace", text: moved })).regrouped).toEqual([
      { number: "5420", name: "Supplies", current: "Office", incoming: "Ministry" },
    ]);
  });

  it("previews without saving, then adds, renames, retires and brings back; nothing is deleted", async () => {
    await addYear(2027);
    unwrap(await importList(2027, chart(["5420", "Supplies"], ["5603", "Events"], ["5607", "Care"], ["5720", "Summer"]), "add"));
    const before = await inYear(2027);
    unwrap(await setAccountRetired(admin, before["5607"].id, true));
    const next = chart(["5420", "Supplies"], ["5603", "Events and meals"], ["5607", "Care"], ["5800", "Youth"], ["5800", "Youth again"]);

    const seen = unwrap(await previewImport(admin, { year: 2027, mode: "replace", text: next }));
    expect(seen.fresh.map((a) => a.number)).toEqual(["5800"]);
    expect(seen.renamed).toEqual([{ number: "5603", current: "Events", incoming: "Events and meals" }]);
    expect(seen.retire.map((a) => a.number)).toEqual(["5720"]);
    expect(seen.restored.map((a) => a.number)).toEqual(["5607"]);
    expect(seen.duplicates).toEqual([{ number: "5800", kept: "Youth", skipped: "Youth again" }]);
    expect(seen.mostOfYear).toBe(false);
    expect((await inYear(2027))["5603"].name).toBe("Events");
    expect((await inYear(2027))["5800"]).toBeUndefined();

    const done = unwrap(await applyImport(admin, { year: 2027, mode: "replace", text: next, expected: seen.fingerprint }));
    expect(done).toEqual({ year: 2027, added: 1, renamed: 1, restored: 1, retired: 1 });
    const after = await inYear(2027);
    expect(after["5603"]).toMatchObject({ id: before["5603"].id, name: "Events and meals" });
    expect(after["5720"]).toMatchObject({ id: before["5720"].id, retired: true });
    expect(after["5607"].retired).toBe(false);
    expect(Object.keys(after)).toHaveLength(5);
  });

  it("'add' only adds new numbers", async () => {
    await addYear(2027);
    unwrap(await importList(2027, chart(["5603", "Events"]), "add"));
    const done = unwrap(await importList(2027, "5801 Kids\n5603 Something else\n5050.1 Leave", "add"));
    expect(done).toMatchObject({ added: 2, renamed: 0, retired: 0 });
    const after = await inYear(2027);
    expect(after["5603"].name).toBe("Events");
    expect(after["5050.1"].name).toBe("Leave");
  });

  it("asks again before retiring more than half of the year's accounts", async () => {
    await addYear(2027);
    unwrap(await importList(2027, chart(["1", "A"], ["2", "B"], ["3", "C"], ["4", "D"])));
    // Exactly half is not more than half.
    expect(unwrap(await previewImport(admin, { year: 2027, mode: "replace", text: "1 A\n2 B" })).mostOfYear).toBe(false);
    const seen = unwrap(await previewImport(admin, { year: 2027, mode: "replace", text: "1 A" }));
    expect(seen.mostOfYear).toBe(true);
    const save = { year: 2027, mode: "replace", text: "1 A", expected: seen.fingerprint };
    expect(await applyImport(admin, save)).toMatchObject({ ok: false, error: { code: "confirm_retire", message: CONFIRM_RETIRE } });
    expect((await setup(2027)).years[0].active).toBe(4);
    unwrap(await applyImport(admin, { ...save, confirmRetire: true }));
    expect((await setup(2027)).years[0]).toEqual({ year: 2027, total: 4, active: 1 });
  });

  it("saves only what the preview showed", async () => {
    await addYear(2027);
    const seen = unwrap(await previewImport(admin, { year: 2027, mode: "add", text: "1 A" }));
    unwrap(await addAccount(admin, { year: 2027, number: "1", name: "Someone else's", group: "" }));
    expect(await applyImport(admin, { year: 2027, mode: "add", text: "1 A", expected: seen.fingerprint })).toMatchObject({ ok: false, error: { code: "stale", message: PREVIEW_STALE } });
    expect(await applyImport(admin, { year: 2027, mode: "add", text: "1 A" })).toMatchObject({ ok: false, error: { code: "stale" } });
    expect(await previewImport(admin, { year: 2027, mode: "add", text: "Expenses" })).toMatchObject({ ok: false, error: { fields: { text: expect.any(String) } } });
    expect(await previewImport(admin, { year: 2028, mode: "add", text: "1 A" })).toMatchObject({ ok: false, error: { code: "not_found" } });
  });
});

describe("mileage rates", () => {
  const add = (from: string, to: string, rate = "0.70") => saveMileageRate(admin, null, { from, to, rate });

  it("never overlap, by the app and by the database", async () => {
    const { rateId } = unwrap(await add("2026-01-01", ""));
    expect(await add("2027-01-01", "")).toMatchObject({ ok: false, error: { fields: { from: expect.stringContaining("overlaps") } } });
    expect(await add("2025-06-01", "2026-01-01")).toMatchObject({ ok: false });
    unwrap(await saveMileageRate(admin, rateId, { from: "2026-01-01", to: "2026-12-31", rate: "0.70" }));
    unwrap(await add("2027-01-01", "", "0.725"));
    expect((await setup()).rates.map((r) => [r.startsOn, r.endsOn, r.rate])).toEqual([
      ["2027-01-01", null, 7250],
      ["2026-01-01", "2026-12-31", 7000],
    ]);
    await expect(ownerDb().execute(sql`INSERT INTO receipt_mileage_rate (id, starts_on, ends_on, rate_ten_thousandths) VALUES (${uuidv7()}, '2026-12-31', '2027-01-01', 5000)`)).rejects.toThrow();
    const events = (await auditEvents()).filter((e) => e.action.startsWith("receipt_rate"));
    expect(JSON.stringify(events.map((e) => e.details))).not.toMatch(/7000|7250|0\.7/);
  });

  it("refuses a bad rate or date", async () => {
    expect(await add("2027-01-01", "", "70")).toMatchObject({ ok: false, error: { fields: { rate: expect.any(String) } } });
    expect(await add("2027-02-30", "")).toMatchObject({ ok: false, error: { fields: { from: expect.any(String) } } });
    expect(await add("2027-02-01", "2027-01-01")).toMatchObject({ ok: false, error: { fields: { to: expect.any(String) } } });
    expect(await saveMileageRate(admin, uuidv7(), { from: "2027-01-01", to: "", rate: "0.5" })).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await saveMileageRate(staff, null, { from: "2027-01-01", to: "", rate: "0.5" })).toMatchObject({ ok: false, error: { code: "forbidden" } });
  });

  it("asks on Home only once the module is open to everyone, and only those who set it up", async () => {
    const then = new Date("2027-03-01T18:00:00Z");
    const later = new Date("2027-05-02T18:00:00Z");
    unwrap(await saveMileageRate(admin, null, { from: "2027-01-01", to: "", rate: "0.70" }, then));
    expect(await isRateCheckDue(admin, later)).toBe(false);
    await open("admins");
    expect(await isRateCheckDue(admin, later)).toBe(false);
    await open("everyone");
    expect(await isRateCheckDue(admin, then)).toBe(false);
    expect(await isRateCheckDue(admin, later)).toBe(true);
    expect(await isRateCheckDue(hm, later)).toBe(false);
    expect(await isRateCheckDue(await financeOn(staff), later)).toBe(true);
    unwrap(await setRateCheckMonths(admin, 3));
    expect(await isRateCheckDue(admin, later)).toBe(false);
    expect(await setRateCheckMonths(admin, 2)).toMatchObject({ ok: false });
    unwrap(await setRateCheckMonths(admin, 1));
    unwrap(await confirmMileageRate(admin, later));
    expect(await isRateCheckDue(admin, later)).toBe(false);
    // Correcting a rate that has ended says nothing about the current one.
    const muchLater = new Date("2027-08-02T18:00:00Z");
    unwrap(await saveMileageRate(admin, null, { from: "2025-01-01", to: "2025-12-31", rate: "0.60" }, muchLater));
    expect(await isRateCheckDue(admin, muchLater)).toBe(true);
  });
});
