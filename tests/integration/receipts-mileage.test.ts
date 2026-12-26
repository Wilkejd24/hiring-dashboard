// Story 21.3: trips, usual trips, saved places and the map services. Every person, place and amount is made up. The
// real place search and routing services are never called: each test hands in a fake, or stubs `fetch`.
import { sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccessRefusedError, type UserActor } from "@/data/access";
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
import { saveMileageRate, searchChurchPlaces, setChurchPlace } from "@/data/access/receipts-setup";
import { getDb } from "@/data/platform/db";
import { MAP_TIMEOUT_MS, mapGet, type MapGet } from "@/data/platform/places";
import { isActive, type NavItem } from "@/components/menu/nav-items";
import { summarizeTrips } from "@/data/receipts/mileage";
import { driveMiles, findPlaces, nameHere } from "@/data/receipts/places";
import { SEARCH_PER_MINUTE, takePlaceRequest } from "@/data/receipts/search-limit";
import { recentPlaces, type TripInput } from "@/data/receipts/trip-model";
import { actorFor, addUser, auditEvents, giveReceiptsTo, type OpenTo, ownerDb, resetDatabase } from "./helpers";

let admin: UserActor, staff: UserActor, other: UserActor, finance: UserActor;

const unwrap = <T>(result: { ok: true; data: T } | { ok: false; error: { message: string } }): T => {
  if (!result.ok) throw new Error(result.error.message);
  return result.data;
};
const open = (to: OpenTo) => giveReceiptsTo(to);

beforeEach(async () => {
  await resetDatabase();
  admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  staff = actorFor(await addUser({ email: "sam@example.org", name: "Sam Staff", appRole: "staff" }));
  other = actorFor(await addUser({ email: "lee@example.org", name: "Lee Other", appRole: "staff" }));
  const books = await addUser({ email: "fin@example.org", name: "Finley Books", appRole: "staff" });
  await ownerDb().execute(sql`UPDATE "user" SET finance_access = true WHERE id = ${books.id}`);
  finance = actorFor({ ...books, financeAccess: true });
  await open("everyone");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  delete process.env.PLACES_TRANSPORT;
});

const diner = { label: "Maple Diner, 10 Oak Avenue, Springfield, IL", lat: 39.8, lon: -89.64 };
const house = { label: "7 Birch Court, Springfield, IL", lat: 39.77, lon: -89.6 };
const trip = (patch: Partial<TripInput> = {}): TripInput => ({ date: "2026-03-05", miles: "12.4", roundTrip: false, purpose: "Youth lunch", from: { label: "Church", lat: 39.7, lon: -89.7 }, to: diner, ...patch });
const mine = async (actor: UserActor) => (await getMileage(actor))!;
const rate = async (value: string, from: string, to: string | null) => expect(await saveMileageRate(admin, null, { rate: value, from, to: to ?? "" })).toMatchObject({ ok: true });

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

/** A fake pair of services that records what it was asked. */
function fakeGet(answer: (path: string, service: string) => unknown) {
  const asked: string[] = [];
  const services: string[] = [];
  const waits: (number | undefined)[] = [];
  const get: MapGet = async (service, path, timeoutMs) => {
    asked.push(path);
    services.push(service);
    waits.push(timeoutMs);
    return answer(path, service);
  };
  return { get, asked, services, waits };
}
const fails = () => {
  throw new Error("nope");
};
const none = fakeGet(() => ({ features: [] }));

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

const feature = (lat: number, lon: number, properties: Record<string, unknown>) => ({ geometry: { coordinates: [lon, lat] }, properties: { countrycode: "US", state: "Illinois", ...properties } });

describe("map services", () => {
  it("finds US places nearest first, marks those past 45 miles, and sends only the words and a rounded point", async () => {
    const { get, asked } = fakeGet(() => ({
      features: [
        feature(41.0, -89.64, { name: "Far Hall", city: "Elsewhere" }),
        feature(39.801234, -89.64, { name: "Maple Diner", housenumber: "10", street: "Oak Avenue", city: "Springfield" }),
        feature(39.8, -89.6, { name: "Abroad", countrycode: "CA" }),
        feature(39.8, -89.6, { name: 7, state: undefined }),
        { geometry: { coordinates: ["x"] } },
        null,
      ],
    }));
    const found = await findPlaces(get, "  maple   diner ", { lat: 39.812345, lon: -89.654321 });
    expect(found.map((p) => [p.name, p.far])).toEqual([["Maple Diner", false], ["Far Hall", true]]);
    expect(found[0].label).toBe("Maple Diner, 10 Oak Avenue, Springfield, IL");
    expect(asked).toEqual(["/api?q=maple%20diner&lat=39.81&lon=-89.65&limit=15&lang=en"]);
    expect(await findPlaces(get, "m", null)).toEqual([]);
    expect(asked).toHaveLength(1);
  });

  it("says search is down, or finds nothing, when a service is down, slow or talking nonsense", async () => {
    const down: MapGet = async () => {
      throw new Error("nope");
    };
    expect(await searchForPlaces(staff, { q: "diner" }, down)).toMatchObject({ ok: false, error: { code: "down" } });
    expect(await driveMiles(down, diner, house)).toEqual({ problem: "down" });
    for (const nonsense of [null, "html", 3, {}, { features: "many" }]) {
      expect(await findPlaces(fakeGet(() => nonsense).get, "diner", null)).toEqual([]);
      expect(await driveMiles(fakeGet(() => nonsense).get, diner, house)).toEqual({ problem: "down" });
    }
    for (const body of [{ code: "NoRoute" }, { code: "Ok", routes: [] }, { code: "Ok", routes: [{ distance: "far" }] }, { code: "Ok", routes: [{ distance: -5 }] }]) {
      expect(await driveMiles(fakeGet(() => body).get, diner, house)).toEqual({ problem: "no_route" });
    }
    expect(await driveMiles(fakeGet(() => ({ code: "Ok", routes: [{ distance: 19_956 }] })).get, diner, house)).toEqual({ miles: 12.4 });
  });

  it("gives up after 4 seconds, without a retry, and names itself plainly", async () => {
    const fetched = vi.fn((_url: string, _init: RequestInit) => new Promise<Response>(() => {}));
    vi.stubGlobal("fetch", fetched);
    vi.useFakeTimers();
    const waiting = expect(mapGet()("photon", "/api?q=x")).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(MAP_TIMEOUT_MS);
    await waiting;
    expect(MAP_TIMEOUT_MS).toBe(4000);
    expect(fetched).toHaveBeenCalledTimes(1);
    expect(fetched.mock.calls[0][1].headers).toEqual({ "User-Agent": "staff-portal/1.0", "Accept-Language": "en" });
    vi.useRealTimers();
    vi.stubGlobal("fetch", async () => new Response("busy", { status: 503 }));
    await expect(mapGet()("osrm", "/route")).rejects.toThrow();
    vi.stubGlobal("fetch", async () => new Response("<html>"));
    await expect(mapGet()("photon", "/api")).rejects.toThrow();
  });

  it("tries a failed search once more, within 5 seconds in all", async () => {
    let calls = 0;
    const second = fakeGet(() => (++calls === 1 ? fails() : { features: [feature(39.8, -89.64, { name: "Maple Diner" })] }));
    expect((await findPlaces(second.get, "diner", null)).map((p) => p.name)).toEqual(["Maple Diner"]);
    expect(second.waits).toEqual([2500, 2500]);
    vi.useFakeTimers();
    const slow = fakeGet(() => {
      vi.advanceTimersByTime(3000);
      return fails();
    });
    await expect(findPlaces(slow.get, "diner", null)).rejects.toThrow();
    expect(slow.waits).toEqual([2500, 2000]);
    vi.useRealTimers();
    const both = fakeGet(fails);
    expect(await searchForPlaces(staff, { q: "diner" }, both.get)).toMatchObject({ ok: false, error: { code: "down", message: "Place search isn’t answering. Type the place and the miles." } });
    expect(both.services).toEqual(["photon", "photon"]);
  });

  it("asks Nominatim when Photon has no name, with only a rounded point", async () => {
    const nominatim = { lat: "39.80002", lon: "-89.64", category: "place", name: "", address: { house_number: "5", road: "Elm Street", town: "Springfield", state: "Illinois", country_code: "us" } };
    const spot = { lat: 39.8000149, lon: -89.6400149 };
    for (const photon of [fails, () => ({ features: [] })]) {
      const { get, asked, services, waits } = fakeGet((_path, service) => (service === "photon" ? photon() : nominatim));
      expect(await nameHere(get, spot, [])).toMatchObject({ label: "5 Elm Street, Springfield, IL", down: false });
      expect(services).toEqual(["photon", "nominatim"]);
      expect(asked[1]).toBe("/reverse?format=jsonv2&lat=39.8&lon=-89.64&zoom=18&addressdetails=1");
      expect(waits).toEqual([2000, 3000]);
    }
    const abroad = { ...nominatim, address: { ...nominatim.address, country_code: "ca" } };
    for (const answer of [abroad, { error: "Unable to geocode" }]) {
      expect(await nameHere(fakeGet((_p, s) => (s === "photon" ? fails() : answer)).get, spot, [])).toMatchObject({ label: "", down: false });
    }
  });

  it("keeps the spot when no service answers", async () => {
    for (const get of [fakeGet(fails).get, fakeGet(() => "<html>").get]) {
      expect(await nameHere(get, { lat: 39.800012, lon: -89.64 }, [])).toEqual({ lat: 39.80001, lon: -89.64, label: "", name: "", down: true });
    }
  });

  it("uses a road's own name with its town, never only a town", async () => {
    const at = { lat: 39.8, lon: -89.64 };
    const road = fakeGet(() => ({ features: [feature(39.8, -89.64, { name: "County Road 5", osm_key: "highway", type: "street", city: "Springfield" })] }));
    expect(await nameHere(road.get, at, [])).toMatchObject({ label: "County Road 5, Springfield, IL", name: "County Road 5" });
    const town = fakeGet((_p, service) =>
      service === "photon"
        ? { features: [feature(39.8, -89.64, { name: "Springfield", osm_key: "place", city: "Springfield" })] }
        : { lat: "39.8", lon: "-89.64", category: "boundary", name: "Springfield", address: { city: "Springfield", state: "Illinois", country_code: "us" } },
    );
    expect(await nameHere(town.get, at, [])).toMatchObject({ label: "", down: false });
  });

  it("asks for the name of a spot saved without one, and keeps the spot with the typed one", async () => {
    const spot = { label: "  ", lat: 39.81, lon: -89.61, here: true as const };
    expect(await addTrip(staff, trip({ to: spot }))).toMatchObject({ ok: false, error: { fields: { to: "Give this place a name." } } });
    expect((await mine(staff)).trips).toEqual([]);
    unwrap(await addTrip(staff, trip({ to: { ...spot, label: "Food pantry" } })));
    expect((await mine(staff)).trips[0].to).toEqual({ label: "Food pantry", lat: 39.81, lon: -89.61 });
  });

  it("names where someone is: a saved place, else the street, else nothing", async () => {
    const { get, asked } = fakeGet(() => ({ features: [feature(39.8, -89.64, { housenumber: "5", street: "Elm Street", city: "Springfield" })] }));
    expect(await nameHere(get, { lat: 39.8001, lon: -89.64 }, [{ name: "Church", lat: 39.8, lon: -89.64 }])).toMatchObject({ label: "Church" });
    expect(asked).toEqual([]);
    expect(await nameHere(get, { lat: 39.8001, lon: -89.64 }, [])).toMatchObject({ label: "5 Elm Street, Springfield, IL", name: "5 Elm Street" });
    expect(await nameHere(fakeGet(() => ({})).get, diner, [])).toMatchObject({ label: "" });
  });

  it("stops one person after 60 requests a minute, counted in the database", async () => {
    const at = new Date();
    for (let i = 0; i < SEARCH_PER_MINUTE; i++) expect(await takePlaceRequest(getDb(), staff.userId, at)).toBe(true);
    expect(await searchForPlaces(staff, { q: "diner" }, none.get)).toMatchObject({ ok: false, error: { code: "busy" } });
    expect(await takePlaceRequest(getDb(), other.userId, at)).toBe(true);
    expect(await takePlaceRequest(getDb(), staff.userId, new Date(at.getTime() + 61_000))).toBe(true);
  });
});

describe("menu and recent places", () => {
  it("marks My receipts or Mileage, never both", () => {
    const item = (key: NavItem["key"]): NavItem => ({ key, href: "/", label: key });
    expect(isActive(item("mileage"), "/receipts/mileage/new")).toBe(true);
    expect(isActive(item("my-receipts"), "/receipts/mileage")).toBe(false);
    expect(isActive(item("my-receipts"), "/receipts")).toBe(true);
    expect(isActive(item("mileage"), "/receipts")).toBe(false);
  });

  it("offers places from past trips once each, never Home or Church", () => {
    const end = (label: string, lat: number | null = null) => ({ label, lat, lon: lat });
    expect(recentPlaces([{ from: end("Home"), to: end("Library") }, { from: end("Church"), to: end("library", 1) }])).toEqual([{ label: "Library", lat: 1, lon: 1 }]);
  });
});
