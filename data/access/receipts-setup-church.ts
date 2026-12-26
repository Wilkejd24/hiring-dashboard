/** The church's own address, the "Church" shortcut on a trip. */

import * as z from "zod";
import { type ActionResult } from "@/data/core/result";
import { getDb } from "@/data/platform/db";
import { mapGet, type MapGet } from "@/data/platform/places";
import { findPlaces, QUERY_MAX, type FoundPlace } from "@/data/receipts/places";
import { takePlaceRequest } from "@/data/receipts/search-limit";
import { readChurchPlace, saveChurchPlaceTx, type SavedPlace } from "@/data/receipts/trips";
import { assertAccess, type Actor } from "./index";
import { assertReceiptsSetup, attempt, change, parse, PERMISSION, SetupRefusal } from "./receipts-setup-change";

export async function getChurchSetup(actor: Actor | null): Promise<SavedPlace | null> {
  await assertReceiptsSetup(actor);
  return readChurchPlace(getDb());
}

/**
 * Story 21.3: the church's own address, the "Church" shortcut when a trip is logged. Searched here as well as on the
 * mileage pages, so it can be set while the module is still closed.
 */
export async function searchChurchPlaces(actor: Actor | null, raw: unknown, get: MapGet = mapGet()): Promise<ActionResult<FoundPlace[]>> {
  return attempt(actor, "receipt_setup.place_searched", "receipt_setup", async () => {
    const q = parse(z.string().trim().min(2, { error: "Type at least two letters." }).max(QUERY_MAX), raw);
    const user = await assertAccess(actor, { permission: PERMISSION, action: "receipt_setup.place_searched", record: { type: "receipt_setup" } });
    if (!(await takePlaceRequest(getDb(), user.userId))) throw new SetupRefusal("busy", "That is a lot of searches. Wait a minute.");
    let found: FoundPlace[];
    try {
      found = await findPlaces(get, q, await readChurchPlace(getDb()));
    } catch {
      throw new SetupRefusal("down", "Search isn’t working right now. Try again later.");
    }
    // A town alone is not the church's address.
    return found.filter((p) => p.precision === "address");
  });
}

const churchSchema = z.object({
  label: z.string().trim().min(1).max(200),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
});

/** Null removes it. Recorded without the address. */
export async function setChurchPlace(actor: Actor | null, raw: unknown): Promise<ActionResult<{ saved: boolean }>> {
  return attempt(actor, "receipt_setup.church_place_set", "receipt_setup", async () => {
    const place = raw === null ? null : parse(churchSchema, raw);
    return change(actor, "receipt_setup.church_place_set", "receipt_setup", async (tx, a) => {
      await saveChurchPlaceTx(tx, place, a.userId);
      return { saved: place !== null };
    });
  });
}
