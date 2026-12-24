import * as z from "zod";
import { churchDate } from "@/src/core/church-date";
import { fail, ok, type ActionResult } from "@/src/core/result";
import { receiptsOpenFor } from "@/src/identity/permissions";
import { getDb, type Tx } from "@/src/platform/db";
import { mapGet, type MapGet } from "@/src/platform/places";
import type { Rate } from "@/src/receipts/mileage";
import { driveMiles, findPlaces, isPoint, nameHere, QUERY_MAX, type FoundPlace, type Here, type Point, type RouteAnswer, type SavedPoint } from "@/src/receipts/places";
import { listRates } from "@/src/receipts/rates";
import { takePlaceRequest } from "@/src/receipts/search-limit";
import { readReceiptSettings } from "@/src/receipts/settings";
import { USUAL_NAME_MAX, type TripInput } from "@/src/receipts/trip-model";
import {
  addTripTx,
  changeTripTx,
  cleanTrip,
  cleanUsualName,
  deleteTripTx,
  listTrips,
  listUsualTrips,
  putBackTripTx,
  readChurchPlace,
  readMyPlaces,
  removeUsualTripTx,
  renameUsualTripTx,
  saveMyPlaceTx,
  saveUsualTripTx,
  type MyPlaces,
  type SavedPlace,
  type TripProblems,
  type TripView,
  type UsualTrip,
} from "@/src/receipts/trips";
import { assertAccess, isAccessRefused, withAccess, type Actor, type UserActor } from "./index";
import { financeInUseTx } from "./receipts-finance";

/**
 * Mileage through the data access layer (story 21.3). Everything here is one's own (`receipts.use`): the owner comes
 * from the actor, never the request. A module closed to the person answers as if there were nothing. Events hold ids
 * only: never a place, a purpose, a distance or a point. Place search writes no event: it reaches no record.
 */

export type { MyPlaces, SavedPlace, TripView, UsualTrip, FoundPlace, Here, RouteAnswer, Rate };

export const TRIP_GONE = "This trip isn't there any more. Reload the page.";
export const TRIP_HANDED_IN = "This trip has been handed in, so it can't be changed.";
export const USUAL_GONE = "This usual trip isn't there any more. Reload the page.";
export const PLACE_DOWN = "Place search isn’t answering. Type the place and the miles.";
export const PLACE_BUSY = "That is a lot of searches. Wait a minute, or type the place and the miles.";

const PERMISSION = "receipts.use" as const;
const isId = (id: unknown): id is string => z.uuid().safeParse(id).success;

const openTx = async (tx: Tx, actor: UserActor) => receiptsOpenFor((await readReceiptSettings(tx)).openTo, actor);

export type Mileage = {
  today: string;
  trips: TripView[];
  usual: UsualTrip[];
  rates: Rate[];
  places: MyPlaces & { church: SavedPlace | null };
};

/** Everything the mileage pages show. Null when the module is closed to the person. */
export async function getMileage(actor: Actor | null, now: Date = new Date()): Promise<Mileage | null> {
  return withAccess<Mileage | null>(
    actor,
    { permission: PERMISSION, action: "receipt_trip.listed", record: { type: "receipt_trip" }, details: (r) => ({ count: r.trips.length }) },
    async (tx, a) => {
      if (!(await openTx(tx, a))) return null;
      const rates = await listRates(tx);
      return {
        today: churchDate(now),
        trips: await listTrips(tx, a.userId, rates),
        usual: await listUsualTrips(tx, a.userId),
        rates,
        places: { ...(await readMyPlaces(tx, a.userId)), church: await readChurchPlace(tx) },
      };
    },
  );
}

class Refusal extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
  }
}

const gone = (message: string) => new Refusal("not_found", message);
const invalid = (fields: Record<string, string> | TripProblems) => new Refusal("invalid_input", "Check the highlighted fields.", fields as Record<string, string>);

type Changed = string | { id: string; as?: string; handInId?: string | null };

/** One recorded change. `run` throws Refusal to leave everything as it was. A closed module changes nothing. */
async function change(actor: Actor | null, action: string, type: string, run: (tx: Tx, actor: UserActor) => Promise<Changed>): Promise<ActionResult<{ id: string }>> {
  try {
    const done = await withAccess<Exclude<Changed, string> | null>(
      actor,
      { permission: PERMISSION, action, allowedAction: (r) => r.as ?? action, record: { type, id: (r) => r.id }, details: (r) => (r.handInId ? { handInId: r.handInId } : {}) },
      async (tx, a) => {
        if (!(await openTx(tx, a))) return null;
        const made = await run(tx, a);
        return typeof made === "string" ? { id: made } : made;
      },
    );
    return done ? ok({ id: done.id }) : fail("not_found", "Receipts isn't available.");
  } catch (error) {
    if (isAccessRefused(error)) return fail("forbidden", error.message);
    if (error instanceof Refusal) return fail(error.code, error.message, error.fields);
    throw error;
  }
}

async function cleaned(tx: Tx, userId: string, input: TripInput) {
  const result = cleanTrip(input, (await readMyPlaces(tx, userId)).home);
  if ("problems" in result) throw invalid(result.problems);
  return result.trip;
}

function usualName(name: unknown): string {
  const clean = cleanUsualName(name);
  if (!clean) throw invalid({ usualName: `Give it a name of up to ${USUAL_NAME_MAX} characters.` });
  return clean;
}

/** `asUsual` (a name) also saves the trip as a usual one. */
export async function addTrip(actor: Actor | null, input: TripInput, asUsual?: string | null) {
  return change(actor, "receipt_trip.added", "receipt_trip", async (tx, a) => {
    const trip = await cleaned(tx, a.userId, input);
    if (asUsual != null) await saveUsualTripTx(tx, a.userId, usualName(asUsual), trip);
    return addTripTx(tx, a.userId, trip);
  });
}

export async function changeTrip(actor: Actor | null, id: string, input: TripInput, asUsual?: string | null) {
  return change(actor, "receipt_trip.changed", "receipt_trip", async (tx, a) => {
    if (!isId(id)) throw gone(TRIP_GONE);
    const trip = await cleaned(tx, a.userId, input);
    // Story 21.12: a handed-in trip may be corrected while Finance is not in use.
    const done = await changeTripTx(tx, a.userId, id, trip, !(await financeInUseTx(tx)), await listRates(tx));
    if (done.found === "missing") throw gone(TRIP_GONE);
    if (done.found === "handed") throw new Refusal("handed_in", TRIP_HANDED_IN);
    if (done.found === "no_rate") throw invalid({ date: "No mileage rate covers that date. Put the trip back first." });
    if (asUsual != null) await saveUsualTripTx(tx, a.userId, usualName(asUsual), trip);
    return done.handedIn ? { id, as: "receipt_trip.corrected", handInId: done.handInId } : id;
  });
}

export async function deleteTrip(actor: Actor | null, id: string) {
  return change(actor, "receipt_trip.deleted", "receipt_trip", async (tx, a) => {
    const done = isId(id) ? await deleteTripTx(tx, a.userId, id, !(await financeInUseTx(tx))) : null;
    if (!done || done.found === "missing") throw gone(TRIP_GONE);
    if (done.found === "handed") throw new Refusal("handed_in", TRIP_HANDED_IN);
    return { id, handInId: done.handInId };
  });
}

/** Story 21.12: one handed-in trip back to "to hand in" by itself. */
export async function putBackTrip(actor: Actor | null, id: string) {
  return change(actor, "receipt_trip.put_back", "receipt_trip", async (tx, a) => {
    const done = isId(id) ? await putBackTripTx(tx, a.userId, id, !(await financeInUseTx(tx))) : null;
    if (!done || done.found === "missing") throw gone(TRIP_GONE);
    if (done.found === "handed") throw new Refusal("handed_in", "Finance is in use, so it stays handed in.");
    return { id, handInId: done.handInId };
  });
}

/** The same trip again, dated today. */
export async function repeatTrip(actor: Actor | null, id: string, now: Date = new Date()) {
  return change(actor, "receipt_trip.added", "receipt_trip", async (tx, a) => {
    const [trip] = isId(id) ? await listTrips(tx, a.userId, [], id) : [];
    if (!trip) throw gone(TRIP_GONE);
    return addTripTx(tx, a.userId, { ...trip, date: churchDate(now) });
  });
}

/** A usual trip, added for today. */
export async function addUsualTripToday(actor: Actor | null, id: string, now: Date = new Date()) {
  return change(actor, "receipt_trip.added", "receipt_trip", async (tx, a) => {
    const usual = (await listUsualTrips(tx, a.userId)).find((u) => u.id === id);
    if (!usual) throw gone(USUAL_GONE);
    return addTripTx(tx, a.userId, { ...usual, date: churchDate(now) });
  });
}

export async function renameUsualTrip(actor: Actor | null, id: string, name: string) {
  return change(actor, "receipt_usual_trip.renamed", "receipt_usual_trip", async (tx, a) => {
    const clean = usualName(name);
    const done = isId(id) ? await renameUsualTripTx(tx, a.userId, id, clean) : "missing";
    if (done === "missing") throw gone(USUAL_GONE);
    if (done === "taken") throw invalid({ usualName: "You already have a usual trip with that name." });
    return id;
  });
}

export async function removeUsualTrip(actor: Actor | null, id: string) {
  return change(actor, "receipt_usual_trip.removed", "receipt_usual_trip", async (tx, a) => {
    if (!isId(id) || !(await removeUsualTripTx(tx, a.userId, id))) throw gone(USUAL_GONE);
    return id;
  });
}

const placeSchema = z.object({
  label: z
    .string()
    .transform((s) => s.trim().replace(/\s+/g, " "))
    .pipe(z.string().min(1).max(200)),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
});

/** Home, or the area to search near. Null removes it. Seen by nobody else. */
export async function saveMyPlace(actor: Actor | null, which: "home" | "area", place: unknown) {
  return change(actor, "receipt_person.place_saved", "receipt_person", async (tx, a) => {
    if (which !== "home" && which !== "area") throw invalid({ place: "Pick a place from the list." });
    const parsed = place === null ? null : placeSchema.safeParse(place);
    if (parsed && !parsed.success) throw invalid({ place: "Pick a place from the list." });
    await saveMyPlaceTx(tx, a.userId, which, parsed ? parsed.data : null);
    return a.userId;
  });
}

// Map services. Each asks the same three things first: permission, the module open, and the person's limit.

export type PlaceResult<T> = ActionResult<T>;

async function mapRequest<T>(actor: Actor | null, action: string, run: (userId: string) => Promise<T>): Promise<PlaceResult<T>> {
  let user: UserActor;
  try {
    user = await assertAccess(actor, { permission: PERMISSION, action, record: { type: "receipt_place" } });
  } catch (error) {
    if (isAccessRefused(error)) return fail("forbidden", error.message);
    throw error;
  }
  const db = getDb();
  if (!receiptsOpenFor((await readReceiptSettings(db)).openTo, user)) return fail("not_found", "Receipts isn't available.");
  if (!(await takePlaceRequest(db, user.userId))) return fail("busy", PLACE_BUSY);
  return ok(await run(user.userId));
}

/**
 * Places for what the person typed. Searched near where they are (when they tapped "Here"), else their area, home or
 * the church. With `areasOnly`, towns and ZIP codes.
 */
export async function searchForPlaces(actor: Actor | null, input: { q: unknown; near?: unknown; areasOnly?: unknown }, get: MapGet = mapGet()): Promise<PlaceResult<FoundPlace[]>> {
  const q = typeof input.q === "string" ? input.q.slice(0, QUERY_MAX) : "";
  const result = await mapRequest(actor, "receipt_place.searched", async (userId) => {
    const given = input.near as Point | null | undefined;
    let near: Point | null = given && isPoint(given) ? given : null;
    if (!near) {
      const mine = await readMyPlaces(getDb(), userId);
      near = mine.area ?? mine.home ?? (await readChurchPlace(getDb()));
    }
    try {
      return await findPlaces(get, q, near, input.areasOnly === true);
    } catch {
      return null;
    }
  });
  if (!result.ok) return result;
  return result.data ? ok(result.data) : fail("down", PLACE_DOWN);
}

export async function namePlaceHere(actor: Actor | null, point: unknown, get: MapGet = mapGet()): Promise<PlaceResult<Here>> {
  const at = point as Point | null;
  if (!at || !isPoint(at)) return fail("invalid_input", "Couldn’t get your location.");
  return mapRequest(actor, "receipt_place.named", async (userId) => {
    const [mine, church] = [await readMyPlaces(getDb(), userId), await readChurchPlace(getDb())];
    const saved: SavedPoint[] = [];
    if (church) saved.push({ name: "Church", lat: church.lat, lon: church.lon });
    if (mine.home) saved.push({ name: "Home", lat: mine.home.lat, lon: mine.home.lon });
    return nameHere(get, at, saved);
  });
}

export async function routeBetween(actor: Actor | null, from: unknown, to: unknown, get: MapGet = mapGet()): Promise<PlaceResult<RouteAnswer>> {
  const [a, b] = [from as Point | null, to as Point | null];
  if (!a || !b || !isPoint(a) || !isPoint(b)) return fail("invalid_input", "Pick both places first.");
  return mapRequest(actor, "receipt_place.routed", () => driveMiles(get, a, b));
}
