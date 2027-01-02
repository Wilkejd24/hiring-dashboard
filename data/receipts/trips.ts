import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { churchDate } from "../core/church-date";
import type { Db, Tx } from "../platform/db";
import { closeIfEmptyTx, heldItemTx, lockHandInOfTx, notesFor, putBackTx } from "./hand-in";
import { isDate, parseMilesX100, rateForDate, tripCents, effectiveMilesX100, type Rate } from "./mileage";
import type { TripState } from "./model";
import { isPoint } from "./places";
import { receiptHandInItem, receiptPerson, receiptSettings, receiptTrip, receiptUsualTrip } from "./schema";
import { PURPOSE_MAX, USUAL_NAME_MAX, type TripEnd, type TripInput } from "./trip-model";

/**
 * A person's trips, usual trips and saved places (story 21.3). Every operation takes the owner's id from the data
 * access layer, and reads and changes only that owner's rows.
 */

export type SavedPlace = { label: string; lat: number; lon: number };
export type MyPlaces = { home: SavedPlace | null; area: SavedPlace | null };

const round5 = (v: number) => Math.round(v * 1e5) / 1e5;
const saved = (label: string | null, lat: number | null, lon: number | null): SavedPlace | null => (label && lat !== null && lon !== null ? { label, lat, lon } : null);
const endOf = (label: string | null, lat: number | null, lon: number | null): TripEnd | null => (label ? { label, lat, lon } : null);

export async function readMyPlaces(db: Db | Tx, ownerId: string): Promise<MyPlaces> {
  const [row] = await db.select().from(receiptPerson).where(eq(receiptPerson.userId, ownerId));
  return { home: saved(row?.homeLabel ?? null, row?.homeLat ?? null, row?.homeLon ?? null), area: saved(row?.areaLabel ?? null, row?.areaLat ?? null, row?.areaLon ?? null) };
}

export async function saveMyPlaceTx(tx: Tx, ownerId: string, which: "home" | "area", place: SavedPlace | null): Promise<void> {
  const values = { label: place?.label ?? null, lat: place ? round5(place.lat) : null, lon: place ? round5(place.lon) : null };
  const set =
    which === "home"
      ? { homeLabel: values.label, homeLat: values.lat, homeLon: values.lon, updatedAt: new Date() }
      : { areaLabel: values.label, areaLat: values.lat, areaLon: values.lon, updatedAt: new Date() };
  await tx.insert(receiptPerson).values({ userId: ownerId, ...set }).onConflictDoUpdate({ target: receiptPerson.userId, set });
}

export async function readChurchPlace(db: Db | Tx): Promise<SavedPlace | null> {
  const [row] = await db.select({ label: receiptSettings.churchLabel, lat: receiptSettings.churchLat, lon: receiptSettings.churchLon }).from(receiptSettings).where(eq(receiptSettings.id, 1));
  return row ? saved(row.label, row.lat, row.lon) : null;
}

/** With no settings row yet the module stays open to nobody, the column's default. */
export async function saveChurchPlaceTx(tx: Tx, place: SavedPlace | null, updatedBy: string): Promise<void> {
  const set = { churchLabel: place?.label ?? null, churchLat: place ? round5(place.lat) : null, churchLon: place ? round5(place.lon) : null, updatedBy, updatedAt: new Date() };
  await tx.insert(receiptSettings).values({ id: 1, ...set }).onConflictDoUpdate({ target: receiptSettings.id, set });
}

/** What a trip or usual trip holds, checked. */
export type CleanTrip = { miles: number; roundTrip: boolean; purpose: string; from: TripEnd | null; to: TripEnd | null };

/**
 * An end as it is stored. Home is private: a Home end, or the person's home address written out, is kept as the word
 * "Home" with no point.
 */
function cleanEnd(end: TripEnd | null | undefined, home: SavedPlace | null): TripEnd | null {
  const label = typeof end?.label === "string" ? end.label.trim().replace(/\s+/g, " ").slice(0, 200) : "";
  if (!label) return null;
  const lower = label.toLowerCase();
  if (lower === "home" || lower === home?.label.toLowerCase()) return { label: "Home", lat: null, lon: null };
  const name = lower === "church" ? "Church" : label;
  return isPoint(end!) ? { label: name, lat: round5(end!.lat!), lon: round5(end!.lon!) } : { label: name, lat: null, lon: null };
}

export type TripProblems = Partial<Record<"date" | "miles" | "purpose" | "from" | "to", string>>;

export const NAME_THE_PLACE = "Give this place a name.";

/** A spot with no name. It is asked for, never dropped. */
const nameless = (end: TripEnd | null | undefined) => !!end && isPoint(end) && !(typeof end.label === "string" && end.label.trim());

export function cleanTrip(input: TripInput, home: SavedPlace | null): { trip: CleanTrip & { date: string } } | { problems: TripProblems } {
  const problems: TripProblems = {};
  const date = isDate(input?.date) && input.date >= "2000-01-01" && input.date <= "2100-12-31" ? input.date : null;
  if (!date) problems.date = "Pick the date of the trip.";
  const miles = parseMilesX100(input?.miles);
  if (miles === null) problems.miles = "Enter the miles as a number greater than zero.";
  const purpose = typeof input?.purpose === "string" ? input.purpose.trim() : "";
  if (purpose.length > PURPOSE_MAX) problems.purpose = "That is too long.";
  for (const which of ["from", "to"] as const) if (nameless(input?.[which])) problems[which] = NAME_THE_PLACE;
  if (!date || miles === null || Object.keys(problems).length > 0) return { problems };
  return { trip: { date, miles, roundTrip: input.roundTrip === true, purpose, from: cleanEnd(input.from, home), to: cleanEnd(input.to, home) } };
}

const columns = (t: CleanTrip) => ({
  miles: t.miles,
  roundTrip: t.roundTrip,
  purpose: t.purpose,
  fromLabel: t.from?.label ?? null,
  fromLat: t.from?.lat ?? null,
  fromLon: t.from?.lon ?? null,
  toLabel: t.to?.label ?? null,
  toLat: t.to?.lat ?? null,
  toLon: t.to?.lon ?? null,
});

export type TripView = CleanTrip & {
  id: string;
  date: string;
  state: TripState;
  /** The church day it was handed in, if it is. */
  handedInDay: string | null;
  /** The note finance sent it back with, if it was. */
  sentBackNote: string | null;
  /** One way times two for a round trip, in hundredths. */
  totalMiles: number;
  /** Ten-thousandths of a dollar; null when no rate covers the date. */
  rate: number | null;
  /** For showing only, unrounded. A total is rounded once, never summed from these. */
  cents: number | null;
};

/**
 * The owner's trips, newest first. A trip a hand-in holds keeps the rate it was handed in at; any other takes the rate
 * of its date.
 */
export async function listTrips(db: Db | Tx, ownerId: string, rates: Rate[], id?: string): Promise<TripView[]> {
  const rows = await db
    .select({ trip: receiptTrip, held: { id: receiptHandInItem.id, rate: receiptHandInItem.rate } })
    .from(receiptTrip)
    .leftJoin(receiptHandInItem, and(eq(receiptHandInItem.tripId, receiptTrip.id), isNull(receiptHandInItem.releasedAt)))
    .where(and(eq(receiptTrip.ownerId, ownerId), id ? eq(receiptTrip.id, id) : undefined))
    .orderBy(desc(receiptTrip.date), desc(receiptTrip.createdAt), desc(receiptTrip.id));
  const notes = await notesFor(db, ownerId);
  return rows.map(({ trip: r, held }) => {
    const totalMiles = effectiveMilesX100(r);
    const rate = r.state !== "to_hand_in" && held?.id ? held.rate : (rateForDate(rates, r.date)?.rate ?? null);
    return {
      id: r.id,
      date: r.date,
      state: r.state,
      handedInDay: r.handedInAt ? churchDate(r.handedInAt) : null,
      sentBackNote: notes.get(r.id) ?? null,
      miles: r.miles,
      roundTrip: r.roundTrip,
      purpose: r.purpose,
      from: endOf(r.fromLabel, r.fromLat, r.fromLon),
      to: endOf(r.toLabel, r.toLat, r.toLon),
      totalMiles,
      rate,
      cents: tripCents({ totalMilesX100: totalMiles, rate }),
    };
  });
}

/** False when a trip with this id is there already, whoever's it is: nothing is written. */
export async function addTripTx(tx: Tx, ownerId: string, id: string, trip: CleanTrip & { date: string }): Promise<boolean> {
  const made = await tx.insert(receiptTrip).values({ id, ownerId, date: trip.date, ...columns(trip) }).onConflictDoNothing().returning({ id: receiptTrip.id });
  return made.length > 0;
}

/**
 * Locks the owner's trip, after the hand-in holding it if one does. "handed" means it can't be changed: it is handed
 * in and `handedToo` is not set (story 21.12: it is set while Finance is not in use).
 */
async function ownTripTx(tx: Tx, ownerId: string, id: string, handedToo: boolean) {
  const handInId = await lockHandInOfTx(tx, ownerId, "trip", id);
  const [row] = await tx
    .select({ state: receiptTrip.state, date: receiptTrip.date })
    .from(receiptTrip)
    .where(and(eq(receiptTrip.id, id), eq(receiptTrip.ownerId, ownerId)))
    .for("update");
  const found: "ok" | "handed" | "missing" = !row ? "missing" : row.state === "to_hand_in" || handedToo ? "ok" : "handed";
  return { found, handInId, handedIn: !!row && row.state !== "to_hand_in", date: row?.date };
}

/** A handed-in trip keeps the rate it was claimed at; moved to another day, it takes that day's rate, and needs one. */
export async function changeTripTx(tx: Tx, ownerId: string, id: string, trip: CleanTrip & { date: string }, handedToo = false, rates: Rate[] = []) {
  const own = await ownTripTx(tx, ownerId, id, handedToo);
  if (own.found !== "ok") return { ...own, found: own.found };
  if (own.handedIn && trip.date !== own.date) {
    const item = await heldItemTx(tx, ownerId, "trip", id);
    if (item) {
      const rate = rateForDate(rates, trip.date)?.rate;
      if (rate === undefined) return { ...own, found: "no_rate" as const };
      await tx.update(receiptHandInItem).set({ rate }).where(eq(receiptHandInItem.id, item.id));
    }
  }
  await tx.update(receiptTrip).set({ date: trip.date, ...columns(trip), updatedAt: new Date() }).where(eq(receiptTrip.id, id));
  return own;
}

export async function deleteTripTx(tx: Tx, ownerId: string, id: string, handedToo = false) {
  const own = await ownTripTx(tx, ownerId, id, handedToo);
  if (own.found === "ok") {
    // A trip that finance sent back, or the person took back, is still named by that old hand-in's released row.
    await tx.delete(receiptHandInItem).where(and(eq(receiptHandInItem.tripId, id), eq(receiptHandInItem.ownerId, ownerId)));
    await tx.delete(receiptTrip).where(eq(receiptTrip.id, id));
    if (own.handInId) await closeIfEmptyTx(tx, own.handInId);
  }
  return own;
}

export async function putBackTripTx(tx: Tx, ownerId: string, id: string, handedToo: boolean) {
  const own = await ownTripTx(tx, ownerId, id, handedToo);
  if (own.found === "ok" && own.handedIn) await putBackTx(tx, ownerId, "trip", id);
  return own;
}

export type UsualTrip = CleanTrip & { id: string; name: string };

export async function listUsualTrips(db: Db | Tx, ownerId: string): Promise<UsualTrip[]> {
  const rows = await db.select().from(receiptUsualTrip).where(eq(receiptUsualTrip.ownerId, ownerId)).orderBy(asc(receiptUsualTrip.label), asc(receiptUsualTrip.id));
  return rows.map((r) => ({
    id: r.id,
    name: r.label,
    miles: r.miles,
    roundTrip: r.roundTrip,
    purpose: r.purpose,
    from: endOf(r.fromLabel, r.fromLat, r.fromLon),
    to: endOf(r.toLabel, r.toLat, r.toLon),
  }));
}

export const cleanUsualName = (name: unknown): string | null => {
  const s = typeof name === "string" ? name.trim().replace(/\s+/g, " ") : "";
  return s && s.length <= USUAL_NAME_MAX ? s : null;
};

/** Saving a name the person already uses replaces that usual trip (old app). */
export async function saveUsualTripTx(tx: Tx, ownerId: string, name: string, trip: CleanTrip): Promise<string> {
  const same = (await listUsualTrips(tx, ownerId)).find((u) => u.name.toLowerCase() === name.toLowerCase());
  if (same) {
    await tx.update(receiptUsualTrip).set({ label: name, ...columns(trip), updatedAt: new Date() }).where(and(eq(receiptUsualTrip.id, same.id), eq(receiptUsualTrip.ownerId, ownerId)));
    return same.id;
  }
  const id = uuidv7();
  await tx.insert(receiptUsualTrip).values({ id, ownerId, label: name, ...columns(trip) });
  return id;
}

export async function renameUsualTripTx(tx: Tx, ownerId: string, id: string, name: string): Promise<"ok" | "taken" | "missing"> {
  const all = await listUsualTrips(tx, ownerId);
  if (!all.some((u) => u.id === id)) return "missing";
  if (all.some((u) => u.id !== id && u.name.toLowerCase() === name.toLowerCase())) return "taken";
  await tx.update(receiptUsualTrip).set({ label: name, updatedAt: new Date() }).where(and(eq(receiptUsualTrip.id, id), eq(receiptUsualTrip.ownerId, ownerId)));
  return "ok";
}

export async function removeUsualTripTx(tx: Tx, ownerId: string, id: string): Promise<boolean> {
  const gone = await tx.delete(receiptUsualTrip).where(and(eq(receiptUsualTrip.id, id), eq(receiptUsualTrip.ownerId, ownerId))).returning({ id: receiptUsualTrip.id });
  return gone.length > 0;
}
