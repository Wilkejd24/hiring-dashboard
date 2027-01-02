/** Place search, "Here" and driving miles for a trip (story 21.3). It writes no event: it reaches no record. */

import { fail, ok, type ActionResult } from "@/data/core/result";
import { can } from "@/data/identity/permissions";
import { getDb } from "@/data/platform/db";
import { mapGet, type MapGet } from "@/data/platform/places";
import { driveMiles, findPlaces, isPoint, nameHere, QUERY_MAX, type FoundPlace, type Here, type Point, type RouteAnswer, type SavedPoint } from "@/data/receipts/places";
import { takePlaceRequest } from "@/data/receipts/search-limit";
import { readChurchPlace, readMyPlaces } from "@/data/receipts/trips";
import { assertAccess, isAccessRefused, type Actor, type UserActor } from "./index";

export const PLACE_DOWN = "Place search isn’t answering. Type the place and the miles.";
export const PLACE_BUSY = "That is a lot of searches. Wait a minute, or type the place and the miles.";

const PERMISSION = "receipts.use" as const;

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
  if (!can(user, "receipts.use")) return fail("not_found", "Receipts isn't available.");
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
