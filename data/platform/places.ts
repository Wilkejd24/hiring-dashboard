/**
 * The free map services the mileage pages use (stories 21.3 and 21.9): Photon finds places, OSRM gives driving miles,
 * and OpenStreetMap's Nominatim is a second chance to name a spot (Here only, never search: its usage policy). Only
 * this file calls them, and only from the server. One request a call, no retry here, a generic client name.
 * Nothing is logged: a request's address holds what someone searched for.
 *
 * `PLACES_TRANSPORT=fake` answers with made-up places and calls nothing (tests).
 */

export type MapService = "photon" | "osrm" | "nominatim";

/** Fetches `path` from a service and gives back its JSON. Throws when it fails or takes longer than `timeoutMs`. */
export type MapGet = (service: MapService, path: string, timeoutMs?: number) => Promise<unknown>;

export const MAP_TIMEOUT_MS = 4000;
const BASE: Record<MapService, string> = {
  photon: "https://photon.komoot.io",
  osrm: "https://router.project-osrm.org",
  nominatim: "https://nominatim.openstreetmap.org",
};
const CLIENT_NAME = "staff-portal/1.0";

const real: MapGet = async (service, path, timeoutMs = MAP_TIMEOUT_MS) => {
  const stop = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLong = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      stop.abort();
      reject(new Error("map service timed out"));
    }, timeoutMs);
  });
  try {
    return await Promise.race([
      (async () => {
        const response = await fetch(`${BASE[service]}${path}`, { headers: { "User-Agent": CLIENT_NAME, "Accept-Language": "en" }, signal: stop.signal });
        // OSRM answers "no route" as 400 with a body that says so.
        if (!response.ok && !(service === "osrm" && response.status === 400)) {
          await response.body?.cancel().catch(() => {});
          throw new Error("map service failed");
        }
        return (await response.json()) as unknown;
      })(),
      tooLong,
    ]);
  } finally {
    clearTimeout(timer);
  }
};

const feature = (lat: number, lon: number, properties: Record<string, string>) => ({ geometry: { coordinates: [lon, lat] }, properties: { countrycode: "US", state: "Illinois", ...properties } });

/**
 * Made-up places near a made-up town. A search holding "searchdown" fails. North of latitude 40 is open country:
 * Photon fails there and Nominatim knows no name.
 */
const fake: MapGet = async (service, path) => {
  if (service === "osrm") return { code: "Ok", routes: [{ distance: 19_956 }] }; // 12.4 miles
  if (service === "nominatim") return { error: "Unable to geocode" };
  if (path.startsWith("/reverse?lat=4")) throw new Error("map service failed");
  if (path.startsWith("/reverse")) return { features: [feature(39.8, -89.64, { housenumber: "5", street: "Elm Street", city: "Springfield" })] };
  if (path.includes("searchdown")) throw new Error("map service failed");
  if (path.includes("osm_tag=place")) return { features: [feature(39.8, -89.65, { name: "Springfield", osm_key: "place" })] };
  return {
    features: [
      feature(39.81, -89.65, { name: "Riverside Library", housenumber: "22", street: "Pine Street", city: "Springfield" }),
      feature(39.8, -89.64, { name: "Maple Diner", housenumber: "10", street: "Oak Avenue", city: "Springfield" }),
    ],
  };
};

export const mapGet = (): MapGet => (process.env.PLACES_TRANSPORT === "fake" ? fake : real);
