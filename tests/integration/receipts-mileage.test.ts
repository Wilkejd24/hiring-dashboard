// Trips, and who may see them.

import { sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { describe, expect, it } from "vitest";
import { AccessRefusedError } from "@/data/access";
import {
  addTrip,
  addUsualTripToday,
  changeTrip,
  deleteTrip,
  getMileage,
  namePlaceHere,
  removeUsualTrip,
  renameUsualTrip,
  repeatTrip,
  routeBetween,
  saveMyPlace,
  searchForPlaces,
  TRIP_GONE,
  TRIP_HANDED_IN,
  USUAL_GONE,
} from "@/data/access/receipts-mileage";
import { searchChurchPlaces, setChurchPlace } from "@/data/access/receipts-setup";
import { mapGet } from "@/data/platform/places";
import { summarizeTrips } from "@/data/receipts/mileage";
import { auditEvents, ownerDb } from "./helpers";
import { admin, staff, other, finance, unwrap, open, diner, house, trip, mine, rate, none, setUpFile } from "./receipts-mileage-setup";

setUpFile();

describe("trips", () => {
  it("doubles a round trip, takes each date's rate, and rounds once on the total", async () => {
    await rate("0.655", "2026-01-01", "2026-03-31");
    await rate("0.70", "2026-04-01", null);
    unwrap(await addTrip(staff, trip({ roundTrip: true })));
    unwrap(await addTrip(staff, trip({ date: "2026-04-02", miles: "3.33" })));
    unwrap(await addTrip(staff, trip({ date: "2025-12-31", miles: "10" })));
    const { trips } = await mine(staff);
    expect(trips.map((t) => [t.date, t.miles, t.totalMiles, t.rate])).toEqual([
      ["2026-04-02", 333, 333, 7000],
      ["2026-03-05", 1240, 2480, 6550],
      ["2025-12-31", 1000, 1000, null],
    ]);
    expect(summarizeTrips(trips.map((t) => ({ totalMilesX100: t.totalMiles, rate: t.rate })))).toMatchObject({ totalMilesX100: 3813, unrated: 1, cents: 1858 });
    // Three trips of 16.244 and two halves: rounded once, the total is not the sum of the rounded lines.
    const lines = [1, 1, 1].map(() => ({ totalMilesX100: 15, rate: 7000 }));
    expect(summarizeTrips(lines).cents).toBe(32);
  });

  it("keeps the rate a hand-in holds, and refuses to change or delete a handed-in trip", async () => {
    await rate("0.50", "2026-01-01", null);
    const { id } = unwrap(await addTrip(staff, trip()));
    const handIn = uuidv7();
    await ownerDb().execute(sql`INSERT INTO receipt_hand_in (id, owner_id) VALUES (${handIn}, ${staff.userId})`);
    await ownerDb().execute(sql`INSERT INTO receipt_hand_in_item (id, hand_in_id, owner_id, trip_id, rate_ten_thousandths) VALUES (${uuidv7()}, ${handIn}, ${staff.userId}, ${id}, 4000)`);
    await ownerDb().execute(sql`UPDATE receipt_trip SET state = 'handed_in' WHERE id = ${id}`);
    expect((await mine(staff)).trips[0]).toMatchObject({ state: "handed_in", rate: 4000 });
    expect(await changeTrip(staff, id, trip({ miles: "1" }))).toMatchObject({ ok: false, error: { message: TRIP_HANDED_IN } });
    expect(await deleteTrip(staff, id)).toMatchObject({ ok: false, error: { message: TRIP_HANDED_IN } });
    // Taken back: it is the person's to change and delete again, though the old hand-in still named it.
    await ownerDb().execute(sql`UPDATE receipt_hand_in_item SET released_at = now() WHERE trip_id = ${id}`);
    await ownerDb().execute(sql`UPDATE receipt_trip SET state = 'to_hand_in' WHERE id = ${id}`);
    expect((await mine(staff)).trips[0]).toMatchObject({ rate: 5000 });
    expect(await deleteTrip(staff, id)).toMatchObject({ ok: true });
    expect((await mine(staff)).trips).toEqual([]);
  });

  it("changes, repeats and refuses bad input", async () => {
    const { id } = unwrap(await addTrip(staff, trip()));
    expect(await changeTrip(staff, id, trip({ miles: "0" }))).toMatchObject({ ok: false, error: { fields: { miles: expect.any(String) } } });
    expect(await addTrip(staff, trip({ date: "2026-02-30" }))).toMatchObject({ ok: false, error: { fields: { date: expect.any(String) } } });
    unwrap(await changeTrip(staff, id, trip({ miles: "20", purpose: "Hospital visit" })));
    unwrap(await repeatTrip(staff, id, new Date("2026-06-10T15:00:00Z")));
    expect((await mine(staff)).trips.map((t) => [t.date, t.miles, t.purpose, t.to?.label])).toEqual([
      ["2026-06-10", 2000, "Hospital visit", diner.label],
      ["2026-03-05", 2000, "Hospital visit", diner.label],
    ]);
  });

  it("keeps Home private: the word, and no point", async () => {
    unwrap(await saveMyPlace(staff, "home", house));
    unwrap(await addTrip(staff, trip({ from: { label: "Home", lat: house.lat, lon: house.lon }, to: { label: house.label.toUpperCase(), lat: house.lat, lon: house.lon } }), "Home and back"));
    const { trips, usual, places } = await mine(staff);
    for (const t of [trips[0], usual[0]]) {
      expect(t.from).toEqual({ label: "Home", lat: null, lon: null });
      expect(t.to).toEqual({ label: "Home", lat: null, lon: null });
    }
    expect(places.home).toMatchObject({ label: house.label });
    expect((await mine(other)).places.home).toBeNull();
    unwrap(await saveMyPlace(staff, "home", null));
    expect((await mine(staff)).places.home).toBeNull();
  });

  it("saves, adds, renames and removes usual trips", async () => {
    unwrap(await addTrip(staff, trip({ roundTrip: true }), "Diner run"));
    unwrap(await addTrip(staff, trip({ miles: "13" }), "diner RUN"));
    let { usual } = await mine(staff);
    expect(usual.map((u) => [u.name, u.miles, u.roundTrip])).toEqual([["diner RUN", 1300, false]]);
    unwrap(await addUsualTripToday(staff, usual[0].id, new Date("2026-07-04T02:00:00Z")));
    expect((await mine(staff)).trips[0]).toMatchObject({ date: "2026-07-03", miles: 1300, purpose: "Youth lunch" });
    unwrap(await renameUsualTrip(staff, usual[0].id, "Lunch"));
    unwrap(await addTrip(staff, trip(), "Visit"));
    ({ usual } = await mine(staff));
    expect(await renameUsualTrip(staff, usual.find((u) => u.name === "Visit")!.id, "lunch")).toMatchObject({ ok: false, error: { fields: { usualName: expect.any(String) } } });
    expect(await addTrip(staff, trip(), "  ")).toMatchObject({ ok: false, error: { fields: { usualName: expect.any(String) } } });
    unwrap(await removeUsualTrip(staff, usual[0].id));
    expect((await mine(staff)).usual).toHaveLength(1);
  });
});

describe("a save sent again after its answer was lost", () => {
  const actions = async () => (await auditEvents()).map((e) => e.action).filter((a) => a.startsWith("receipt_trip.") && a !== "receipt_trip.listed");

  it("adds one trip, takes what was corrected since, and logs one 'added'", async () => {
    const id = crypto.randomUUID();
    expect(await addTrip(staff, trip(), "Diner run", id)).toEqual({ ok: true, data: { id } });
    expect(await addTrip(staff, trip({ miles: "15", purpose: "Hospital visit" }), "Diner run", id)).toEqual({ ok: true, data: { id } });
    const { trips, usual } = await mine(staff);
    expect(trips.map((t) => [t.id, t.miles, t.purpose])).toEqual([[id, 1500, "Hospital visit"]]);
    expect(usual.map((u) => [u.name, u.miles])).toEqual([["Diner run", 1500]]);
    expect(await actions()).toEqual(["receipt_trip.added", "receipt_trip.changed"]);
  });

  it("holds a trip handed in meanwhile to the rules for changing one, and saves nothing it refuses", async () => {
    const id = crypto.randomUUID();
    unwrap(await addTrip(staff, trip(), null, id));
    await ownerDb().execute(sql`UPDATE receipt_trip SET state = 'handed_in' WHERE id = ${id}`);
    expect(await addTrip(staff, trip({ miles: "15" }), "Diner run", id)).toMatchObject({ ok: false, error: { message: TRIP_HANDED_IN } });
    const { trips, usual } = await mine(staff);
    expect(trips.map((t) => t.miles)).toEqual([1240]);
    expect(usual).toEqual([]);
  });

  it("refuses another person's id like a missing trip, and one that is no id", async () => {
    const id = crypto.randomUUID();
    unwrap(await addTrip(staff, trip(), null, id));
    const usualId = (unwrap(await addTrip(other, trip({ miles: "1" }), "Theirs")), (await mine(other)).usual[0].id);
    const own = (await mine(other)).trips[0].id;
    for (const result of [await addTrip(other, trip(), "Mine", id), await repeatTrip(other, own, new Date(), id), await addUsualTripToday(other, usualId, new Date(), id), await addTrip(other, trip(), null, "not-an-id")]) {
      expect(result).toMatchObject({ ok: false, error: { code: "not_found", message: TRIP_GONE } });
    }
    expect((await mine(other)).usual.map((u) => u.name)).toEqual(["Theirs"]);
    expect((await mine(staff)).trips.map((t) => t.miles)).toEqual([1240]);
  });

  it("adds one trip for one press of repeat or usual, and two for two presses", async () => {
    const { id } = unwrap(await addTrip(staff, trip(), "Diner run"));
    const usualId = (await mine(staff)).usual[0].id;
    const [one, two] = [crypto.randomUUID(), crypto.randomUUID()];
    for (const press of [one, one]) unwrap(await repeatTrip(staff, id, new Date(), press));
    for (const press of [two, two]) unwrap(await addUsualTripToday(staff, usualId, new Date(), press));
    expect((await mine(staff)).trips).toHaveLength(3);
    expect((await actions()).filter((a) => a === "receipt_trip.added")).toHaveLength(3);
    unwrap(await repeatTrip(staff, id));
    unwrap(await repeatTrip(staff, id));
    expect((await mine(staff)).trips).toHaveLength(5);
  });
});

describe("who may", () => {
  it("is refused on every read, change and search: another person, finance without a hand-in, a closed module", async () => {
    const { id } = unwrap(await addTrip(staff, trip(), "Diner run"));
    const usualId = (await mine(staff)).usual[0].id;
    for (const actor of [other, finance]) {
      expect((await mine(actor)).trips).toEqual([]);
      expect((await mine(actor)).usual).toEqual([]);
      for (const result of [await changeTrip(actor, id, trip()), await deleteTrip(actor, id), await repeatTrip(actor, id)]) {
        expect(result).toMatchObject({ ok: false, error: { message: TRIP_GONE } });
      }
      for (const result of [await addUsualTripToday(actor, usualId), await renameUsualTrip(actor, usualId, "Mine"), await removeUsualTrip(actor, usualId)]) {
        expect(result).toMatchObject({ ok: false, error: { message: USUAL_GONE } });
      }
    }
    for (const openTo of ["nobody", "admins"] as const) {
      await open(openTo);
      await expect(getMileage(staff)).rejects.toBeInstanceOf(AccessRefusedError);
      const closed = [
        await addTrip(staff, trip()),
        await changeTrip(staff, id, trip()),
        await deleteTrip(staff, id),
        await repeatTrip(staff, id),
        await addUsualTripToday(staff, usualId),
        await renameUsualTrip(staff, usualId, "Mine"),
        await removeUsualTrip(staff, usualId),
        await saveMyPlace(staff, "home", house),
        await searchForPlaces(staff, { q: "diner" }, none.get),
        await namePlaceHere(staff, diner, none.get),
        await routeBetween(staff, diner, house, none.get),
      ];
      for (const result of closed) expect(result).toMatchObject({ ok: false, error: { code: "forbidden" } });
    }
    expect(none.asked).toEqual([]);
    await expect(getMileage(null)).rejects.toBeInstanceOf(AccessRefusedError);
    expect(await addTrip(null, trip())).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await searchForPlaces(null, { q: "diner" }, none.get)).toMatchObject({ ok: false, error: { code: "forbidden" } });
  });

  it("writes no place, purpose, distance or point to the audit log", async () => {
    // Long enough that no timestamp or id in the log can match them by chance.
    const church = { lat: 39.70123, lon: -89.70456 };
    const secretTrip = trip({ purpose: "Secretpurpose", from: { label: "Church", ...church } });
    const { id } = unwrap(await addTrip(staff, secretTrip, "Secretname"));
    unwrap(await changeTrip(staff, id, secretTrip));
    unwrap(await saveMyPlace(staff, "home", house));
    unwrap(await setChurchPlace(admin, { label: "1 Chapel Lane, Springfield, IL", ...church }));
    unwrap(await deleteTrip(staff, id));
    const written = JSON.stringify(await auditEvents());
    expect(written).toContain("receipt_trip.added");
    for (const secret of ["Secret", "Birch", "Chapel", "Diner", "39.70123", "89.70456", "1240"]) expect(written).not.toContain(secret);
  });

  it("lets only whoever sets receipts up set the church's place, even while the module is closed", async () => {
    await open("nobody");
    const place = { label: "1 Chapel Lane, Springfield, IL", lat: 39.7, lon: -89.7 };
    expect(await setChurchPlace(staff, place)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await searchChurchPlaces(staff, "chapel", none.get)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    unwrap(await setChurchPlace(finance, place));
    process.env.PLACES_TRANSPORT = "fake";
    expect(unwrap(await searchChurchPlaces(admin, "diner", mapGet())).length).toBeGreaterThan(0);
    await open("everyone");
    expect((await mine(staff)).places.church).toEqual(place);
    unwrap(await setChurchPlace(admin, null));
    expect((await mine(staff)).places.church).toBeNull();
  });
});
