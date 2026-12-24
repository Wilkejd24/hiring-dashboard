import type { MapGet } from "../platform/places";

/**
 * Place search and driving distance (story 21.3), with the old app's rules (src/lib/geo.ts): US places only, nearest
 * first, "far" past 45 miles. Every answer from a service is treated as untrusted: a field that is not what it should
 * be is left out, never trusted.
 */

export type Point = { lat: number; lon: number };

export type FoundPlace = Point & {
  /** Stored with the trip: "Maple Diner, 10 Oak Avenue, Springfield, IL". */
  label: string;
  name: string;
  address: string;
  /** "address" for a house, a named place or a street; "area" for a city, ZIP or larger. */
  precision: "address" | "area";
  /** Straight-line miles from the point searched near; null when there is none. */
  away: number | null;
  far: boolean;
};

export const FAR_MILES = 45;
/** "Here" takes a saved place's name when it is within this many miles of it. */
export const SAVED_NEAR_MILES = 0.1;
/** "Here" uses a business's name only when the business is this close. */
const BUSINESS_NEAR_MILES = 30 / 1609.344;
const METERS_PER_MILE = 1609.344;
export const QUERY_MAX = 200;

const roundTo = (v: number, places: number) => Math.round(v * 10 ** places) / 10 ** places;
export const isPoint = (p: { lat: unknown; lon: unknown }): boolean =>
  typeof p.lat === "number" && typeof p.lon === "number" && Number.isFinite(p.lat) && Number.isFinite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180;

export function haversineMiles(a: Point, b: Point): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * 3958.8 * Math.asin(Math.sqrt(h));
}

const STATES: Record<string, string> = {
  Alabama: "AL", Alaska: "AK", Arizona: "AZ", Arkansas: "AR", California: "CA", Colorado: "CO", Connecticut: "CT", Delaware: "DE",
  "District of Columbia": "DC", Florida: "FL", Georgia: "GA", Hawaii: "HI", Idaho: "ID", Illinois: "IL", Indiana: "IN", Iowa: "IA",
  Kansas: "KS", Kentucky: "KY", Louisiana: "LA", Maine: "ME", Maryland: "MD", Massachusetts: "MA", Michigan: "MI", Minnesota: "MN",
  Mississippi: "MS", Missouri: "MO", Montana: "MT", Nebraska: "NE", Nevada: "NV", "New Hampshire": "NH", "New Jersey": "NJ",
  "New Mexico": "NM", "New York": "NY", "North Carolina": "NC", "North Dakota": "ND", Ohio: "OH", Oklahoma: "OK", Oregon: "OR",
  Pennsylvania: "PA", "Rhode Island": "RI", "South Carolina": "SC", "South Dakota": "SD", Tennessee: "TN", Texas: "TX", Utah: "UT",
  Vermont: "VT", Virginia: "VA", Washington: "WA", "West Virginia": "WV", Wisconsin: "WI", Wyoming: "WY", "Puerto Rico": "PR",
};

type Props = Partial<Record<"name" | "housenumber" | "street" | "city" | "district" | "locality" | "county" | "state" | "countrycode" | "osm_key" | "type", string>>;
type Hit = Point & { props: Props };

const PROPS = ["name", "housenumber", "street", "city", "district", "locality", "county", "state", "countrycode", "osm_key", "type"] as const;

/** The US places in a Photon answer. Anything malformed is dropped. */
function hits(answer: unknown): Hit[] {
  const features = (answer as { features?: unknown } | null)?.features;
  if (!Array.isArray(features)) return [];
  return features.flatMap((f: unknown) => {
    const feature = f as { geometry?: { coordinates?: unknown }; properties?: Record<string, unknown> } | null;
    const c = feature?.geometry?.coordinates;
    const point = { lat: Array.isArray(c) ? c[1] : null, lon: Array.isArray(c) ? c[0] : null };
    if (!isPoint(point)) return [];
    const props: Props = {};
    for (const key of PROPS) {
      const value = feature?.properties?.[key];
      if (typeof value === "string" && value.trim()) props[key] = value.trim().slice(0, 100);
      else if (key === "housenumber" && typeof value === "number") props[key] = String(value);
    }
    if (props.countrycode?.toUpperCase() !== "US") return [];
    return [{ lat: point.lat as number, lon: point.lon as number, props }];
  });
}

const stateShort = (p: Props) => (p.state ? (STATES[p.state] ?? p.state) : "");
const cityOf = (p: Props) => p.city || p.locality || p.district || "";
const streetOf = (p: Props) => [p.housenumber, p.street].filter(Boolean).join(" ");

function unique(parts: string[]): string[] {
  const out: string[] = [];
  for (const part of parts) if (part && !out.some((x) => x.toLowerCase() === part.toLowerCase())) out.push(part);
  return out;
}

/** "Maple Diner, 10 Oak Avenue, Springfield, IL": name, street, city, state, none repeated. */
function labelOf(p: Props): string {
  const state = p.state?.toLowerCase() === p.name?.toLowerCase() ? "" : stateShort(p);
  return unique([p.name ?? "", streetOf(p), cityOf(p), state]).join(", ").slice(0, 200);
}

/** The short name, and the street-and-city line under it. */
function partsOf(p: Props): { name: string; address: string } {
  const name = p.name || streetOf(p) || cityOf(p) || p.state || "";
  const rest = unique([streetOf(p), cityOf(p)]).filter((x) => x.toLowerCase() !== name.toLowerCase());
  const state = stateShort(p);
  if (rest.length === 0 && state && state.toLowerCase() !== name.toLowerCase()) rest.push(state);
  return { name, address: rest.join(", ") };
}

const AREA_TYPES = new Set(["city", "district", "locality", "county", "state", "country", "postcode"]);
const precisionOf = (p: Props): "address" | "area" =>
  !p.housenumber && (p.osm_key === "place" || p.osm_key === "boundary" || AREA_TYPES.has(p.type ?? "")) ? "area" : "address";

/**
 * Places by name or address, biased toward `near` and nearest first, marked `far` past 45 miles. Only the search text
 * and a point rounded to about a kilometre are sent. With `areasOnly`, towns and ZIP codes in the service's own order.
 */
export async function findPlaces(get: MapGet, query: string, near: Point | null, areasOnly = false): Promise<FoundPlace[]> {
  const q = query.trim().replace(/\s+/g, " ").slice(0, QUERY_MAX);
  if (q.length < 2) return [];
  const centre = near ? { lat: roundTo(near.lat, 2), lon: roundTo(near.lon, 2) } : null;
  const bias = centre ? `&lat=${centre.lat}&lon=${centre.lon}` : "";
  const answer = await get("photon", `/api?q=${encodeURIComponent(q)}${bias}&limit=15&lang=en${areasOnly ? "&osm_tag=place" : ""}`);
  const found = hits(answer).flatMap((h) => {
    const label = labelOf(h.props);
    if (!label) return [];
    const away = centre ? roundTo(haversineMiles(centre, h), 1) : null;
    return [{ lat: h.lat, lon: h.lon, label, ...partsOf(h.props), precision: areasOnly ? ("area" as const) : precisionOf(h.props), away, far: away !== null && away > FAR_MILES }];
  });
  if (!areasOnly && centre) found.sort((a, b) => a.away! - b.away!);
  return found.slice(0, 10);
}

export type SavedPoint = Point & { name: "Church" | "Home" };
/** What to call where someone is. `label` is "" when the service knows nothing there. */
export type Here = Point & { label: string; name: string };

/**
 * Within 0.1 mile of a saved place, that place. Otherwise the street address, or a business's name only when it is
 * within 30 m. A failing service leaves the label empty; the saved places still answer.
 */
export async function nameHere(get: MapGet, point: Point, saved: SavedPoint[]): Promise<Here> {
  const at = { lat: roundTo(point.lat, 5), lon: roundTo(point.lon, 5) };
  const close = saved
    .map((s) => ({ s, d: haversineMiles(point, s) }))
    .filter((x) => x.d <= SAVED_NEAR_MILES)
    .sort((a, b) => a.d - b.d)[0];
  if (close) return { ...at, label: close.s.name, name: close.s.name };

  let found: Hit[] = [];
  try {
    found = hits(await get("photon", `/reverse?lat=${roundTo(point.lat, 4)}&lon=${roundTo(point.lon, 4)}&limit=10&lang=en`));
  } catch {
    found = [];
  }
  const byDistance = [...found].sort((a, b) => haversineMiles(point, a) - haversineMiles(point, b));
  const business = byDistance.find((h) => h.props.name && !["highway", "place", "boundary"].includes(h.props.osm_key ?? "") && haversineMiles(point, h) <= BUSINESS_NEAR_MILES);
  if (business) return { ...at, label: labelOf(business.props), name: partsOf(business.props).name };
  const addr = byDistance.find((h) => h.props.housenumber && h.props.street) ?? byDistance.find((h) => h.props.street);
  if (!addr) return { ...at, label: "", name: "" };
  const street = streetOf(addr.props);
  return { ...at, label: labelOf({ ...addr.props, name: undefined, housenumber: undefined, street }), name: street };
}

export type RouteAnswer = { miles: number } | { problem: "no_route" | "down" };

/** Driving miles, one way, to a tenth. */
export async function driveMiles(get: MapGet, from: Point, to: Point): Promise<RouteAnswer> {
  const at = (p: Point) => `${roundTo(p.lon, 4)},${roundTo(p.lat, 4)}`;
  let answer: unknown;
  try {
    answer = await get("osrm", `/route/v1/driving/${at(from)};${at(to)}?overview=false&alternatives=false`);
  } catch {
    return { problem: "down" };
  }
  const body = answer as { code?: unknown; routes?: unknown } | null;
  if (typeof body?.code !== "string") return { problem: "down" };
  const meters = Array.isArray(body.routes) ? (body.routes[0] as { distance?: unknown } | undefined)?.distance : undefined;
  if (body.code !== "Ok" || typeof meters !== "number" || !Number.isFinite(meters)) return { problem: "no_route" };
  const miles = roundTo(meters / METERS_PER_MILE, 1);
  return miles > 0 && miles <= 100_000 ? { miles } : { problem: "no_route" };
}
