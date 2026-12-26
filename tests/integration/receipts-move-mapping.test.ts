// Story 21.6: what each thing in the old receipt app becomes. Pure functions, no database. Every person, shop, place,
// amount and file is made up.
import { describe, expect, it } from "vitest";
import { handInDays, mapFile, mapReceipt, mapSettings, mapTrip, moveId, oldTotals, planAccounts, planRates } from "@/data/receipts/move/mapping";
import { isEmptyDraft, type OldFile, type OldReceipt, type OldSettings, type OldTrip } from "@/data/receipts/move/wire";

const receipt = (over: Partial<OldReceipt> = {}): OldReceipt => ({
  id: "r1",
  name: "Paper",
  vendor: "Paper Lantern Supply",
  vendorNormalized: "paper lantern supply",
  date: "2026-12-08",
  subtotalCents: null,
  taxCents: null,
  tipCents: null,
  totalCents: 4210,
  currency: "USD",
  paymentMethod: null,
  cardLast4: null,
  purpose: "",
  reimbursable: true,
  status: "unsubmitted",
  submittedAt: null,
  reimbursedAt: null,
  exportedAt: null,
  readingStatus: "ok",
  confidence: null,
  totalsDifferenceCents: null,
  draft: false,
  createdAt: "2026-12-08T18:00:00.000Z",
  updatedAt: "2026-12-09T18:00:00.000Z",
  splits: [],
  lines: [],
  files: [],
  ...over,
});

const file = (over: Partial<OldFile> = {}): OldFile => ({
  id: "f1",
  position: 0,
  kind: "image",
  mime: "image/jpeg",
  pages: 1,
  sha256: "a".repeat(64),
  createdAt: "2026-12-08T18:00:00.000Z",
  has: { original: 1000, readable: 800, thumbnail: 100 },
  ...over,
});

const trip = (over: Partial<OldTrip> = {}): OldTrip => ({
  id: "t1",
  date: "2026-12-03",
  miles: 1070,
  roundTrip: true,
  purpose: "Visit",
  fromLabel: "Church",
  fromLat: 39.7,
  fromLon: -89.7,
  toLabel: "Maple Diner",
  toLat: 39.8,
  toLon: -89.6,
  createdAt: "2026-12-03T18:00:00.000Z",
  ...over,
});

const account = (id: string) => (id === "a1" ? "11111111-1111-4111-8111-111111111111" : id === "a2" ? "22222222-2222-4222-8222-222222222222" : null);
const map = (over: Partial<OldReceipt> = {}) => mapReceipt(receipt(over), account);

describe("a receipt's state", () => {
  it("not submitted is to hand in, and a draft stays a draft", () => {
    expect(map().row).toMatchObject({ state: "to_hand_in", draft: false, handedInAt: null, finishedAt: null });
    expect(map({ draft: true }).row).toMatchObject({ state: "to_hand_in", draft: true });
  });

  it("submitted is handed in, on the day it was submitted", () => {
    const m = map({ status: "submitted", submittedAt: "2026-12-10T15:00:00.000Z" });
    expect(m.row).toMatchObject({ state: "handed_in", handedInAt: new Date("2026-12-10T15:00:00.000Z"), finishedAt: null });
  });

  it("reimbursed is paid back for own money and done for the church card", () => {
    const done = { status: "reimbursed", submittedAt: "2026-12-10T15:00:00.000Z", reimbursedAt: "2026-12-12T15:00:00.000Z" };
    expect(map(done).row).toMatchObject({ paidBy: "own", state: "paid_back", finishedAt: new Date("2026-12-12T15:00:00.000Z") });
    expect(map({ ...done, reimbursable: false }).row).toMatchObject({ paidBy: "church_card", state: "done" });
  });

  it('"pay me back" on is own money, off is church card', () => {
    expect(map({ reimbursable: true }).row.paidBy).toBe("own");
    expect(map({ reimbursable: false }).row.paidBy).toBe("church_card");
  });

  it("a draft that was submitted stops being a draft, and is named", () => {
    const m = map({ draft: true, status: "submitted", submittedAt: "2026-12-10T15:00:00.000Z" });
    expect(m.row).toMatchObject({ draft: false, state: "handed_in" });
    expect(m.problems.join()).toMatch(/unfinished/);
  });

  it("never asks the AI to read a moved receipt again", () => {
    for (const readingStatus of ["pending", "failed", "skipped", null]) expect(map({ readingStatus }).row.readingState).toBe("skipped");
    expect(map({ readingStatus: "ok" }).row.readingState).toBe("ok");
  });

  it("keeps the old times, so an unchanged record can be told from a changed one", () => {
    const row = map().row;
    expect(row.createdAt).toEqual(new Date("2026-12-08T18:00:00.000Z"));
    expect(row.updatedAt).toEqual(row.createdAt);
  });
});

describe("a receipt's values", () => {
  it("keeps cents as they are, without cutting long text", () => {
    const purpose = "x".repeat(3000);
    expect(map({ totalCents: -250, taxCents: 0, purpose }).row).toMatchObject({ totalCents: -250, taxCents: 0, purpose });
  });

  it("names what does not fit, and says what happens to it", () => {
    const m = map({ date: "12/08/2026", totalCents: 3_000_000_000, cardLast4: "42", currency: "CAD" });
    expect(m.row).toMatchObject({ date: null, totalCents: null, cardLast4: null, currency: "CAD" });
    expect(m.problems).toHaveLength(4);
    expect(map({ totalCents: 10.5 }).row.totalCents).toBe(11);
    expect(map({ totalCents: 10.5 }).problems).toHaveLength(1);
  });

  it("gives a single split the whole total, as the portal stores it, and keeps the parts of a split", () => {
    expect(map({ splits: [{ accountId: "a1", amountCents: null, note: null }] }).splits).toEqual([{ accountId: account("a1"), amountCents: 4210, note: null }]);
    const parts = [
      { accountId: "a1", amountCents: 4000, note: null },
      { accountId: "a2", amountCents: 210, note: "tape" },
    ];
    expect(map({ splits: parts }).splits).toEqual([
      { accountId: account("a1"), amountCents: 4000, note: null },
      { accountId: account("a2"), amountCents: 210, note: "tape" },
    ]);
  });

  it("keeps a part whose account cannot move, with no account, and names it", () => {
    const m = map({ splits: [{ accountId: "gone", amountCents: null, note: null }] });
    expect(m.splits).toEqual([{ accountId: null, amountCents: 4210, note: null }]);
    expect(m.problems.join()).toMatch(/no account/);
  });
});

describe("files", () => {
  it("moves the original, the readable copy and the thumbnail of a photo", () => {
    expect(mapFile(file(), "Paper")).toMatchObject({ kind: "image", slots: { original: "original", readable: "readable", thumbnail: "thumbnail" }, problems: [] });
  });

  it("leaves a PDF's page pictures behind: the portal draws the PDF itself", () => {
    expect(mapFile(file({ kind: "pdf", mime: "application/pdf" }), "Paper").slots).toEqual({ original: "original", thumbnail: "thumbnail" });
  });

  it("names a missing original and moves the copy there is", () => {
    const m = mapFile(file({ has: { original: null, readable: 800, thumbnail: null } }), "Paper");
    expect(m).toMatchObject({ kind: "image", slots: { original: "readable", readable: "readable" } });
    expect(m.problems.join()).toMatch(/missing/);
    const none = mapFile(file({ has: { original: null, readable: null, thumbnail: 100 } }), "Paper");
    expect(none.slots).toBeNull();
    expect(none.problems.join()).toMatch(/missing/);
  });

  it("names a file too large to keep", () => {
    const m = mapFile(file({ has: { original: 26 * 1024 * 1024, readable: null, thumbnail: null } }), "Paper");
    expect(m.slots).toBeNull();
    expect(m.problems.join()).toMatch(/25 MB/);
  });
});

describe("trips and the day they were added", () => {
  const settings: OldSettings = { roleTitle: "", homeLabel: "5 Elm Court, Springfield", homeLat: 39.1, homeLon: -89.1, homePrecision: "address" };
  const stateFor = (createdAt: string) => mapTrip(trip({ createdAt }), null).row!.state;

  it("added up to 2026-12-24, church time, is handed in; later is to hand in", () => {
    expect(stateFor("2026-12-01T12:00:00.000Z")).toBe("handed_in");
    // 11:59 pm on the 24th in Chicago is already the 25th in UTC.
    expect(stateFor("2026-12-25T05:59:59.999Z")).toBe("handed_in");
    expect(stateFor("2026-12-25T06:00:00.000Z")).toBe("to_hand_in");
  });

  it("goes by when it was added, not by the trip's date", () => {
    expect(mapTrip(trip({ date: "2026-12-30", createdAt: "2026-12-23T12:00:00.000Z" }), null).row!.state).toBe("handed_in");
    expect(mapTrip(trip({ date: "2026-01-05", createdAt: "2026-12-28T12:00:00.000Z" }), null).row!.state).toBe("to_hand_in");
    expect(mapTrip(trip({ createdAt: null }), null).row!.state).toBe("handed_in");
  });

  it("keeps a home address private", () => {
    const m = mapTrip(trip({ fromLabel: "5 elm court, springfield", toLabel: "Home" }), settings);
    expect(m.row).toMatchObject({ fromLabel: "Home", fromLat: null, fromLon: null, toLabel: "Home", toLat: null, toLon: null });
    // A town searched near is an ordinary place name.
    expect(mapTrip(trip({ fromLabel: "Springfield" }), { ...settings, homeLabel: "Springfield", homePrecision: "area" }).row!.fromLabel).toBe("Springfield");
  });

  it("names a trip that cannot be kept", () => {
    expect(mapTrip(trip({ miles: 0 }), null)).toMatchObject({ row: null, problems: [expect.stringMatching(/miles/)] });
    expect(mapTrip(trip({ date: "soon" }), null)).toMatchObject({ row: null, problems: [expect.stringMatching(/date/)] });
  });
});

describe("hand-ins", () => {
  it("is one per day submitted, church time, for what is still handed in", () => {
    const rows = [
      map({ id: "a", status: "submitted", submittedAt: "2026-12-10T15:00:00.000Z" }),
      map({ id: "b", status: "submitted", submittedAt: "2026-12-11T05:00:00.000Z" }), // the evening of the 10th in Chicago
      map({ id: "c", status: "submitted", submittedAt: "2026-12-11T15:00:00.000Z" }),
      map({ id: "d", status: "reimbursed", submittedAt: "2026-12-10T15:00:00.000Z" }),
      map({ id: "e" }),
    ].map((m) => m.row);
    expect(handInDays(rows)).toEqual([
      { day: "2026-12-10", handedInAt: new Date("2026-12-10T15:00:00.000Z"), oldIds: ["a", "b"] },
      { day: "2026-12-11", handedInAt: new Date("2026-12-11T15:00:00.000Z"), oldIds: ["c"] },
    ]);
  });
});

describe("what everyone shares", () => {
  const old = (over = {}) => ({ id: "a1", year: 2026, number: "5120", name: "Office supplies", group: null, sort: 0, archivedAt: null, createdAt: null, ...over });

  it("adds only the accounts the portal lacks, and never changes one", () => {
    const plan = planAccounts(
      [old(), old({ id: "a2", number: "5130", name: "Books" }), old({ id: "a3", number: "5140", name: "Food" }), old({ id: "a4", number: "54X", name: "Odd" })],
      [
        { id: "p1", year: 2026, number: "5120", name: "Office supplies" },
        { id: "p2", year: 2026, number: "5130", name: "Printing" },
      ],
    );
    expect(plan.add.map((a) => a.number)).toEqual(["5140"]);
    expect(plan.targets.get("a1")).toBe("p1");
    expect(plan.targets.get("a2")).toBe("p2");
    expect(plan.targets.get("a3")).toBe(moveId("account", "a3"));
    expect(plan.targets.has("a4")).toBe(false);
    expect(plan.problems).toHaveLength(2);
    expect(plan.problems.join()).toMatch(/Books/);
    expect(plan.problems.join()).toMatch(/54X/);
  });

  it("adds only the rates that touch no rate the portal has", () => {
    const plan = planRates(
      [
        { id: "1", from: "2024-01-01", to: "2024-12-31", rate: 6700 },
        { id: "2", from: "2025-01-01", to: "2025-12-31", rate: 7000 },
        { id: "3", from: "2026-01-01", to: null, rate: 7250 },
      ],
      [
        { startsOn: "2025-01-01", endsOn: "2025-12-31", rate: 7000 },
        { startsOn: "2026-01-01", endsOn: null, rate: 7000 },
      ],
    );
    expect(plan.add.map((r) => r.id)).toEqual(["1"]);
    expect(plan.problems).toHaveLength(1);
    expect(plan.problems[0]).toMatch(/2026-01-01/);
  });

  it("fills a person's home or area and role title only where there is nothing yet", () => {
    const address: OldSettings = { roleTitle: "Youth Leader", homeLabel: "5 Elm Court", homeLat: 39.1, homeLon: -89.1, homePrecision: "address" };
    expect(mapSettings(address, null)).toEqual({ homeLabel: "5 Elm Court", homeLat: 39.1, homeLon: -89.1, roleTitle: "Youth Leader" });
    expect(mapSettings({ ...address, homePrecision: null }, null)).toEqual({ areaLabel: "5 Elm Court", areaLat: 39.1, areaLon: -89.1, roleTitle: "Youth Leader" });
    expect(mapSettings(address, { homeLabel: "Elsewhere", areaLabel: null, roleTitle: "Pastor" })).toEqual({});
  });
});

describe("totals by person and year", () => {
  it("adds up the backup's own rows, round trips twice", () => {
    const totals = oldTotals({
      receipts: [receipt(), receipt({ id: "r2", date: "2025-03-01", totalCents: 100, files: [file()] }), receipt({ id: "r3", date: null, totalCents: null, draft: true })],
      trips: [trip(), trip({ id: "t2", date: "2025-02-02", miles: 500, roundTrip: false })],
    });
    expect(totals).toEqual([
      { year: "2026", receipts: 1, cents: 4210, trips: 1, miles: 2140, files: 0 },
      { year: "2025", receipts: 1, cents: 100, trips: 1, miles: 500, files: 1 },
      { year: "No date", receipts: 1, cents: 0, trips: 0, miles: 0, files: 0 },
    ]);
  });

  it("leaves an empty unfinished upload out", () => {
    expect(isEmptyDraft(receipt({ draft: true, vendor: "", date: null, totalCents: null }))).toBe(true);
    expect(isEmptyDraft(receipt({ draft: true, vendor: "", date: null, totalCents: null, files: [file()] }))).toBe(false);
    expect(oldTotals({ receipts: [receipt({ draft: true, vendor: "", date: null, totalCents: null })], trips: [] })).toEqual([]);
  });
});

describe("ids", () => {
  it("are the same for the same old record, differ by kind, and are uuids marked as moved", () => {
    expect(moveId("receipt", "x")).toBe(moveId("receipt", "x"));
    expect(moveId("receipt", "x")).not.toBe(moveId("trip", "x"));
    expect(moveId("receipt", "x")).toMatch(/^6d6f7665-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});
