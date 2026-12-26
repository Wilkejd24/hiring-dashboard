// Handing in, taking back, paying back and sending back.

import { sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { describe, expect, it } from "vitest";
import { type UserActor } from "@/data/access";
import { addReceiptFile, deleteReceipt, getReceiptView, listReceiptRows, saveReceipt, setReceiptPaidBy } from "@/data/access/receipts-add";
import {
  countWaiting,
  getFinance,
  getFinanceExport,
  getFinanceHandIn,
  getHandInSummary,
  handIn,
  markPaidBack,
  OWN_HAND_IN,
  sendBack,
  setReceiptAccount,
  takeBack,
  undoPaidBack,
} from "@/data/access/receipts-hand-in";
import { changeTrip, deleteTrip } from "@/data/access/receipts-mileage";
import { receiptHandIn, receiptHandInItem } from "@/data/receipts/schema";
import { receiptsNeedChecking } from "@/app/(staff)/receipts/home-card";
import { auditEvents, nonIdDetails, ownerDb, setFinance } from "./helpers";
import {
  staff,
  other,
  finance,
  finance2,
  account,
  unwrap,
  JPEG,
  form,
  receiptOf,
  tripInput,
  tripOf,
  receiptRow,
  tripRow,
  screenOf,
  financeOf,
  tripsOf,
  ready,
  setUpFile,
} from "./receipts-hand-in-setup";

setUpFile();

describe("handing in", () => {
  it("marks a trip handed in, on its own or with receipts, with the date", async () => {
    const trip = await tripOf(staff);
    expect(unwrap(await handIn(staff, { receiptIds: [], tripIds: [trip], totalCents: 1498 }))).toMatchObject({ count: 1, totalCents: 1498 });
    expect(await tripRow(trip)).toMatchObject({ state: "handed_in" });
    expect((await tripsOf(staff))[0]).toMatchObject({ state: "handed_in", handedInDay: expect.stringMatching(/^\d{4}-\d\d-\d\d$/), rate: 7000 });

    const things = await ready();
    unwrap(await handIn(staff, things.all));
    for (const id of [things.own.id, things.card.id]) {
      expect((await getReceiptView(staff, id))!).toMatchObject({ state: "handed_in", handedInDay: expect.any(String) });
    }
    expect((await listReceiptRows(staff))!.every((r) => r.state === "handed_in" && r.handedInDay)).toBe(true);
    expect((await tripsOf(staff)).every((t) => t.state === "handed_in")).toBe(true);
    expect(await getHandInSummary(staff)).toMatchObject({ count: 0, cents: 0, owed: 1498 + 4210 + 1498 });
    expect((await screenOf(staff)).waiting).toHaveLength(2);
  });

  it("cannot be changed, deleted or handed in again, on any path", async () => {
    const things = await ready();
    unwrap(await handIn(staff, things.all));
    expect(await saveReceipt(staff, things.own.id, form({ total: "1.00" }))).toMatchObject({ ok: false });
    expect(await deleteReceipt(staff, things.own.id)).toMatchObject({ ok: false });
    expect(await setReceiptPaidBy(staff, things.own.id, "church_card")).toMatchObject({ ok: false });
    expect(await setReceiptAccount(staff, things.own.id, account)).toMatchObject({ ok: false, error: { code: "handed_in" } });
    expect(await addReceiptFile(staff, { receiptId: things.own.id, fileId: uuidv7(), append: true, last: true, original: JPEG, readable: JPEG, thumbnail: JPEG })).toMatchObject({ ok: false });
    expect(await changeTrip(staff, things.trip, { ...tripInput, miles: "99" })).toMatchObject({ ok: false });
    expect(await deleteTrip(staff, things.trip)).toMatchObject({ ok: false });
    // The same things again are the same hand-in; with something more, nothing is handed in.
    const extra = await tripOf(staff, { date: "2026-12-04" });
    expect(await handIn(staff, { ...things.all, tripIds: [things.trip, extra], totalCents: 9006 })).toMatchObject({ ok: false, error: { code: "handed" } });
    expect(await tripRow(extra)).toMatchObject({ state: "to_hand_in" });
    expect(await ownerDb().select().from(receiptHandIn)).toHaveLength(1);
    expect(await receiptRow(things.own.id)).toMatchObject({ totalCents: 4210, paidBy: "own" });
  });

  it("is one hand-in however often and from however many phones it is pressed", async () => {
    const things = await ready();
    const both = await Promise.all([handIn(staff, things.all), handIn(staff, things.all), handIn(staff, things.all)]);
    expect(new Set(both.map((r) => unwrap(r).handInId)).size).toBe(1);
    expect(await ownerDb().select().from(receiptHandIn)).toHaveLength(1);
    expect(await ownerDb().select().from(receiptHandInItem)).toHaveLength(3);
    expect(unwrap(await handIn(staff, things.all))).toEqual(unwrap(both[0]!));
  });

  it("lets only one of two different hand-ins that share a thing through", async () => {
    const things = await ready();
    const results = await Promise.all([handIn(staff, things.all), handIn(staff, { receiptIds: [], tripIds: [things.trip], totalCents: 1498 })]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(await ownerDb().select().from(receiptHandIn)).toHaveLength(1);
  });

  it("leaves nothing handed in when it fails halfway", async () => {
    const things = await ready();
    // The trips are written last: make that write fail.
    await ownerDb().execute(sql`CREATE FUNCTION fail_trip() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'made to fail'; END $$`);
    await ownerDb().execute(sql`CREATE TRIGGER fail_trip BEFORE UPDATE ON receipt_trip FOR EACH ROW EXECUTE FUNCTION fail_trip()`);
    try {
      await expect(handIn(staff, things.all)).rejects.toThrow();
    } finally {
      await ownerDb().execute(sql`DROP TRIGGER fail_trip ON receipt_trip`);
      await ownerDb().execute(sql`DROP FUNCTION fail_trip`);
    }
    expect(await ownerDb().select().from(receiptHandIn)).toEqual([]);
    expect(await ownerDb().select().from(receiptHandInItem)).toEqual([]);
    for (const id of [things.own.id, things.card.id]) expect(await receiptRow(id)).toMatchObject({ state: "to_hand_in", handedInAt: null });
    expect(await tripRow(things.trip)).toMatchObject({ state: "to_hand_in", handedInAt: null });
  });

  it("refuses what is not ready and a total that has changed, and hands in none of it", async () => {
    const good = await receiptOf(staff);
    const noAccount = await receiptOf(staff, { splits: [] });
    const unrated = await tripOf(staff, { date: "2025-11-01" });
    const draft = uuidv7();
    unwrap(await addReceiptFile(staff, { receiptId: draft, fileId: uuidv7(), append: false, last: true, original: JPEG, readable: JPEG, thumbnail: JPEG }));
    expect(await getHandInSummary(staff)).toMatchObject({ count: 3, needs: { check: 1, account: 1, rate: 1 } });
    for (const extra of [{ receiptIds: [noAccount.id] }, { receiptIds: [draft] }, { tripIds: [unrated] }]) {
      expect(await handIn(staff, { receiptIds: [good.id, ...(extra.receiptIds ?? [])], tripIds: extra.tripIds ?? [], totalCents: 4210 })).toMatchObject({ ok: false, error: { code: "not_ready" } });
    }
    expect(await handIn(staff, { receiptIds: [good.id], tripIds: [], totalCents: 1 })).toMatchObject({ ok: false, error: { code: "changed" } });
    expect(await handIn(staff, { receiptIds: [], tripIds: [], totalCents: 0 })).toMatchObject({ ok: false });
    expect(await receiptRow(good.id)).toMatchObject({ state: "to_hand_in" });
    unwrap(await setReceiptAccount(staff, noAccount.id, account));
    unwrap(await handIn(staff, { receiptIds: [good.id, noAccount.id], tripIds: [], totalCents: 8420 }));
  });

  it("keeps the rate it was handed in at after the rate changes", async () => {
    const trip = await tripOf(staff);
    unwrap(await handIn(staff, { receiptIds: [], tripIds: [trip], totalCents: 1498 }));
    await ownerDb().execute(sql`UPDATE receipt_mileage_rate SET rate_ten_thousandths = 9000`);
    expect((await tripsOf(staff))[0]).toMatchObject({ rate: 7000 });
    expect((await screenOf(staff)).waiting[0]!.content.trips[0]).toMatchObject({ rate: 7000 });
    expect((await getHandInSummary(staff))!.owed).toBe(1498);
  });
});

describe("taking back, paying back and sending back", () => {
  async function handedIn(actor: UserActor = staff) {
    const things = await ready(actor);
    return { ...things, id: unwrap(await handIn(actor, things.all)).handInId };
  }

  it("takes a whole hand-in back until finance has acted", async () => {
    const h = await handedIn();
    expect(await takeBack(other, h.id)).toMatchObject({ ok: false, error: { code: "not_found" } });
    unwrap(await takeBack(staff, h.id));
    expect(await tripRow(h.trip)).toMatchObject({ state: "to_hand_in", handedInAt: null });
    expect(await receiptRow(h.own.id)).toMatchObject({ state: "to_hand_in" });
    expect((await financeOf()).waiting).toEqual([]);
    const again = unwrap(await handIn(staff, h.all)).handInId;
    expect(again).not.toBe(h.id);
    unwrap(await markPaidBack(finance, again));
    expect(await takeBack(staff, again)).toMatchObject({ ok: false, error: { code: "acted" } });
  });

  it("marks own money and mileage paid back, records who and when, and can be undone", async () => {
    const h = await handedIn();
    expect((await financeOf()).waiting.map((w) => w.id)).toEqual([h.id]);
    expect(await countWaiting(finance)).toBe(1);
    unwrap(await markPaidBack(finance, h.id));
    unwrap(await markPaidBack(finance, h.id));
    expect(await receiptRow(h.own.id)).toMatchObject({ state: "paid_back" });
    expect(await tripRow(h.trip)).toMatchObject({ state: "paid_back" });
    expect(await receiptRow(h.card.id)).toMatchObject({ state: "done" });
    expect((await financeOf()).finished[0]).toMatchObject({ id: h.id, finishedByName: "Fin Money", finishedAt: expect.any(Date) });
    expect((await getHandInSummary(staff))!.owed).toBe(0);
    // The search by person and year, the same for the list and the spreadsheet.
    const year = (await financeOf()).years[0]!;
    for (const [search, count] of [[{ person: staff.userId, year }, 1], [{ person: other.userId }, 0], [{ year: "1999" }, 0]] as const) {
      expect((await getFinance(finance, search))!.finished).toHaveLength(count);
      expect((await getFinanceExport(finance, { state: "finished", ...search }))!.groups).toHaveLength(count);
    }
    unwrap(await undoPaidBack(finance, h.id));
    expect(await tripRow(h.trip)).toMatchObject({ state: "handed_in", finishedAt: null });
    expect((await financeOf()).finished).toEqual([]);
    expect((await financeOf()).waiting).toHaveLength(1);
  });

  it("sends one thing back with a note; the rest stays and can be paid", async () => {
    const h = await handedIn();
    const detail = (await getFinanceHandIn(finance, h.id))!;
    const item = detail.content.trips[0]!.itemId;
    expect(await sendBack(finance, h.id, item, "  ")).toMatchObject({ ok: false });
    expect(await sendBack(finance, h.id, uuidv7(), "No")).toMatchObject({ ok: false });
    unwrap(await sendBack(finance, h.id, item, "Which hospital?"));
    expect(await tripRow(h.trip)).toMatchObject({ state: "to_hand_in" });
    expect((await tripsOf(staff))[0]).toMatchObject({ sentBackNote: "Which hospital?" });
    expect((await getHandInSummary(staff))!.sentBack).toEqual([{ id: h.trip, kind: "trip", note: "Which hospital?" }]);
    // So Home does not say that nothing needs them (story 19.26).
    expect(await receiptsNeedChecking(Promise.resolve([await getHandInSummary(staff), null, null]))).toBe(true);
    expect((await getFinanceHandIn(finance, h.id))!.content.trips).toEqual([]);
    unwrap(await markPaidBack(finance, h.id));
    expect(await tripRow(h.trip)).toMatchObject({ state: "to_hand_in" });
    expect(await receiptRow(h.own.id)).toMatchObject({ state: "paid_back" });
    expect(await sendBack(finance, h.id, detail.content.receipts[0]!.itemId, "Late")).toMatchObject({ ok: false, error: { code: "finished" } });
    // Only the one sent back is there to hand in again, and the note goes once it is.
    unwrap(await handIn(staff, { receiptIds: [], tripIds: [h.trip], totalCents: 1498 }));
    expect((await tripsOf(staff))[0]).toMatchObject({ sentBackNote: null });
  });

  it("drops a hand-in from finance once everything in it was sent back", async () => {
    const trip = await tripOf(staff);
    const id = unwrap(await handIn(staff, { receiptIds: [], tripIds: [trip], totalCents: 1498 })).handInId;
    unwrap(await sendBack(finance, id, (await getFinanceHandIn(finance, id))!.content.trips[0]!.itemId, "Fix"));
    expect((await financeOf()).waiting).toEqual([]);
    expect(await markPaidBack(finance, id)).toMatchObject({ ok: false });
  });

  it("lets nobody finish their own, unless nobody else has finance access, and records that", async () => {
    const h = await handedIn(finance);
    expect((await financeOf()).waiting[0]).toMatchObject({ mine: true });
    expect((await financeOf()).alone).toBe(false);
    expect(await markPaidBack(finance, h.id)).toMatchObject({ ok: false, error: { message: OWN_HAND_IN } });
    expect(await sendBack(finance, h.id, (await getFinanceHandIn(finance, h.id))!.content.trips[0]!.itemId, "x")).toMatchObject({ ok: false, error: { code: "own" } });
    unwrap(await markPaidBack(finance2, h.id));
    expect(await undoPaidBack(finance, h.id)).toMatchObject({ ok: false, error: { code: "own" } });
    unwrap(await undoPaidBack(finance2, h.id));
    await setFinance(finance2.userId, false);
    expect((await financeOf()).alone).toBe(true);
    unwrap(await markPaidBack(finance, h.id));
    const events = await auditEvents();
    expect(events.filter((e) => e.action === "receipt_hand_in.paid_back").map((e) => e.details)).toEqual([{ own: false }, { own: true }]);
  });

  it("keeps only ids, counts and reasons in the record of what happened", async () => {
    const h = await handedIn();
    unwrap(await sendBack(finance, h.id, (await getFinanceHandIn(finance, h.id))!.content.trips[0]!.itemId, "Secret words"));
    const events = (await auditEvents()).filter((e) => e.action.startsWith("receipt_hand_in"));
    expect(events.length).toBeGreaterThan(1);
    expect(JSON.stringify(events)).not.toContain("Secret words");
    for (const e of events) expect(nonIdDetails((e.details ?? {}) as Record<string, unknown>, new Set(["not_ready", "changed"]))).toEqual([]);
  });
});
