// The map services, the menu and recent places.

import { describe, expect, it, vi } from "vitest";
import { addTrip, searchForPlaces } from "@/data/access/receipts-mileage";
import { getDb } from "@/data/platform/db";
import { MAP_TIMEOUT_MS, mapGet, type MapGet } from "@/data/platform/places";
import { isActive, type NavItem } from "@/components/menu/nav-items";
import { driveMiles, findPlaces, nameHere } from "@/data/receipts/places";
import { SEARCH_PER_MINUTE, takePlaceRequest } from "@/data/receipts/search-limit";
import { recentPlaces } from "@/data/receipts/trip-model";
import { staff, other, unwrap, diner, house, trip, mine, fakeGet, fails, none, feature, setUpFile } from "./receipts-mileage-setup";

setUpFile();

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
