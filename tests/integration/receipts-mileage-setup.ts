// Shared setup for the mileage tests.

// Story 21.3: trips, usual trips, saved places and the map services. Every person, place and amount is made up. The
// real place search and routing services are never called: each test hands in a fake, or stubs `fetch`.

import { sql } from "drizzle-orm";
import { afterEach, beforeEach, expect, vi } from "vitest";
import { type UserActor } from "@/data/access";
import { getMileage } from "@/data/access/receipts-mileage";
import { saveMileageRate } from "@/data/access/receipts-setup";
import { type MapGet } from "@/data/platform/places";
import { type TripInput } from "@/data/receipts/trip-model";
import { actorFor, addUser, giveReceiptsTo, type OpenTo, ownerDb, resetDatabase } from "./helpers";

export let admin: UserActor, staff: UserActor, other: UserActor, finance: UserActor;

export const unwrap = <T>(result: { ok: true; data: T } | { ok: false; error: { message: string } }): T => {
  if (!result.ok) throw new Error(result.error.message);
  return result.data;
};

export const open = (to: OpenTo) => giveReceiptsTo(to);

export const diner = { label: "Maple Diner, 10 Oak Avenue, Springfield, IL", lat: 39.8, lon: -89.64 };

export const house = { label: "7 Birch Court, Springfield, IL", lat: 39.77, lon: -89.6 };

export const trip = (patch: Partial<TripInput> = {}): TripInput => ({ date: "2026-03-05", miles: "12.4", roundTrip: false, purpose: "Youth lunch", from: { label: "Church", lat: 39.7, lon: -89.7 }, to: diner, ...patch });

export const mine = async (actor: UserActor) => (await getMileage(actor))!;

export const rate = async (value: string, from: string, to: string | null) => expect(await saveMileageRate(admin, null, { rate: value, from, to: to ?? "" })).toMatchObject({ ok: true });

/** A fake pair of services that records what it was asked. */
export function fakeGet(answer: (path: string, service: string) => unknown) {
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

export const fails = () => {
  throw new Error("nope");
};

export const none = fakeGet(() => ({ features: [] }));

export const feature = (lat: number, lon: number, properties: Record<string, unknown>) => ({ geometry: { coordinates: [lon, lat] }, properties: { countrycode: "US", state: "Illinois", ...properties } });

export function setUpFile() {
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
}
