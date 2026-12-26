// The chart of accounts and mileage rates.

import { sql } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { v7 as uuidv7 } from "uuid";
import {
  addAccount,
  addChartYear,
  applyImport,
  confirmMileageRate,
  CONFIRM_RETIRE,
  isRateCheckDue,
  PREVIEW_STALE,
  previewImport,
  renameAccount,
  saveMileageRate,
  setAccountRetired,
  setRateCheckMonths,
} from "@/data/access/receipts-setup";
import { auditEvents, ownerDb, textOf } from "./helpers";
import { admin, hm, staff, financeOn, open, unwrap, chart, importList, setup, inYear, addYear, setUpFile } from "./receipts-setup";

const request = vi.hoisted(() => ({ cookie: "" }));

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: request.cookie }),
  cookies: async () => ({ get: () => undefined, set: () => undefined }),
}));

setUpFile();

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
    expect(textOf(events.map((e) => e.details))).not.toMatch(/Paid|Supplies|Office|People|5050/);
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
    expect(textOf(events.map((e) => e.details))).not.toMatch(/7000|7250|0\.7/);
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
