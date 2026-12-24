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
/** How long "Here" waits for each service, and search for Photon: each try, and both tries together. */
export const HERE_PHOTON_MS = 2000;
export const HERE_NOMINATIM_MS = 3000;
export const SEARCH_TRY_MS = 2500;
export const SEARCH_ALL_MS = 5000;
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
 * A failing service is asked once more; throws when that fails too, within 5 seconds in all.
 */
export async function findPlaces(get: MapGet, query: string, near: Point | null, areasOnly = false): Promise<FoundPlace[]> {
  const q = query.trim().replace(/\s+/g, " ").slice(0, QUERY_MAX);
  if (q.length < 2) return [];
  const centre = near ? { lat: roundTo(near.lat, 2), lon: roundTo(near.lon, 2) } : null;
  const bias = centre ? `&lat=${centre.lat}&lon=${centre.lon}` : "";
  const path = `/api?q=${encodeURIComponent(q)}${bias}&limit=15&lang=en${areasOnly ? "&osm_tag=place" : ""}`;
  const started = Date.now();
  const answer = await get("photon", path, SEARCH_TRY_MS).catch(() => get("photon", path, Math.min(SEARCH_TRY_MS, SEARCH_ALL_MS - (Date.now() - started))));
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
/** What to call where someone is. `label` is "" when no name was found; `down` when no service answered at all. */
export type Here = Point & { label: string; name: string; down: boolean };

/** The places in a Photon answer, or null when it is not an answer. */
const photonNear = (answer: unknown): Hit[] | null => (Array.isArray((answer as { features?: unknown } | null)?.features) ? hits(answer) : null);

/** Nominatim's one place, read as untrusted and put in Photon's shape. Null when it is not an answer. */
function nominatimNear(answer: unknown): Hit[] | null {
  const body = answer as { lat?: unknown; lon?: unknown; name?: unknown; category?: unknown; address?: unknown; error?: unknown } | null;
  // "Unable to geocode": it answered, and knows nothing there.
  if (typeof body?.error === "string") return [];
  if (!body || typeof body.address !== "object" || body.address === null) return null;
  const a = body.address as Record<string, unknown>;
  return hits({
    features: [
      {
        geometry: { coordinates: [body.lon, body.lat].map((v) => (typeof v === "string" && v.trim() ? Number(v) : v)) },
        properties: {
          name: body.name,
          osm_key: body.category,
          housenumber: a.house_number,
          street: a.road ?? a.pedestrian,
          city: a.city ?? a.town ?? a.village ?? a.hamlet,
          state: a.state,
          countrycode: a.country_code,
        },
      },
    ],
  });
}

/**
 * A business within 30 m, else house number and street, else street, else a road's own name with its town. Never only
 * a town.
 */
function nameAmong(point: Point, found: Hit[]): { label: string; name: string } | null {
  const byDistance = [...found].sort((a, b) => haversineMiles(point, a) - haversineMiles(point, b));
  const business = byDistance.find((h) => h.props.name && !["highway", "place", "boundary"].includes(h.props.osm_key ?? "") && haversineMiles(point, h) <= BUSINESS_NEAR_MILES);
  if (business) return { label: labelOf(business.props), name: partsOf(business.props).name };
  const onStreet = byDistance.find((h) => h.props.housenumber && h.props.street) ?? byDistance.find((h) => h.props.street);
  // A highway typed "house" is a bus stop or the like, not a road.
  const road = byDistance.find((h) => h.props.osm_key === "highway" && h.props.name && h.props.type !== "house");
  const addr = onStreet?.props ?? (road && { ...road.props, street: road.props.name });
  if (!addr) return null;
  const street = streetOf(addr);
  return { label: labelOf({ ...addr, name: undefined, housenumber: undefined, street }), name: street };
}

/**
 * Within 0.1 mile of a saved place, that place, and no service is asked. Otherwise Photon, then Nominatim. With no name
 * from either the label is empty, and the caller still has the spot.
 */
export async function nameHere(get: MapGet, point: Point, saved: SavedPoint[]): Promise<Here> {
  const at = { lat: roundTo(point.lat, 5), lon: roundTo(point.lon, 5) };
  const close = saved
    .map((s) => ({ s, d: haversineMiles(point, s) }))
    .filter((x) => x.d <= SAVED_NEAR_MILES)
    .sort((a, b) => a.d - b.d)[0];
  if (close) return { ...at, label: close.s.name, name: close.s.name, down: false };

  const [lat, lon] = [roundTo(point.lat, 4), roundTo(point.lon, 4)];
  const services = [
    () => get("photon", `/reverse?lat=${lat}&lon=${lon}&limit=10&lang=en`, HERE_PHOTON_MS).then(photonNear),
    () => get("nominatim", `/reverse?format=jsonv2&lat=${lat}&lon=${lon}&zoom=18&addressdetails=1`, HERE_NOMINATIM_MS).then(nominatimNear),
  ];
  let answered = false;
  for (const ask of services) {
    const found = await ask().catch(() => null);
    if (!found) continue;
    answered = true;
    const named = nameAmong(point, found);
    if (named) return { ...at, ...named, down: false };
  }
  return { ...at, label: "", name: "", down: !answered };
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
