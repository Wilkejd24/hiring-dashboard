/** The two places of a trip and the miles between them: finding the route, the shortcuts and where the person is. */

import { useEffect, useRef, useState } from "react";
import type { Mileage, TripView } from "@/data/access/receipts-mileage";
import { recentPlaces, shortPlace, type TripEnd } from "@/data/receipts/trip-model";
import { currentPoint, locationAllowed, lookupHere, lookupPlaces, lookupRoute } from "./lookup";
import { type Shortcut } from "@/components/receipts/place-field";
import type { TripPractice } from "./trip-form";

const ROUTE_DOWN = "Couldn’t get the distance. Type the miles.";

export function useTripRoute(data: Mileage, trip: TripView | undefined, practice: TripPractice | undefined) {
  const start = practice?.start;
  const [from, setFrom] = useState<TripEnd | null>(trip?.from ?? start?.from ?? null);
  const [to, setTo] = useState<TripEnd | null>(trip?.to ?? start?.to ?? null);
  const [miles, setMiles] = useState(trip ? String(trip.miles / 100) : (start?.miles ?? ""));
  /** The miles as the map gave them, or as they were: only other miles were typed. */
  const [given, setGiven] = useState(miles);
  const [route, setRoute] = useState<"idle" | "busy" | "done" | "problem">("idle");
  const [routeNote, setRouteNote] = useState("");

  const here = useRef<{ lat: number; lon: number } | null>(null);
  const routeAsked = useRef(0);
  /** Miles typed since a place last changed are never written over. */
  const milesTyped = useRef(false);

  const { home, church } = data.places;
  /** Home is stored without its point, so it is looked up again from the person's own places. */
  const point = (e: TripEnd | null) => {
    if (!e) return null;
    if (e.lat !== null && e.lon !== null) return { lat: e.lat, lon: e.lon };
    return e.label === "Home" && home ? { lat: home.lat, lon: home.lon } : null;
  };

  // Story 21.12: as in the old app, a new trip looks for where the person is. Only when that asks them nothing.
  const [spot, setSpot] = useState<TripEnd | null>(null);
  const looking = !trip && !practice;
  useEffect(() => {
    if (!looking) return;
    let gone = false;
    void (async () => {
      if (!(await locationAllowed())) return;
      const at = await currentPoint();
      if (gone || "problem" in at) return;
      here.current = at;
      const result = await lookupHere(at);
      if (!gone && result.ok && result.data.label) setSpot({ label: result.data.label, lat: result.data.lat, lon: result.data.lon });
    })();
    return () => {
      gone = true;
    };
  }, [looking]);

  const giveMiles = (value: string) => {
    setMiles(value);
    setGiven(value);
  };

  const typeMiles = (value: string) => {
    milesTyped.current = true;
    setMiles(value);
  };

  async function findRoute(a: TripEnd | null, b: TripEnd | null, keep: boolean) {
    const asked = ++routeAsked.current;
    milesTyped.current = false;
    const [from, to] = [point(a), point(b)];
    setRouteNote("");
    if (!from || !to) {
      setRoute("idle");
      if (!keep) giveMiles("");
      return;
    }
    setRoute("busy");
    const result = await (practice?.route ?? lookupRoute)(from, to);
    if (asked !== routeAsked.current) return;
    if (result.ok && "miles" in result.data) {
      setRoute("done");
      if (!milesTyped.current) giveMiles(String(result.data.miles));
      return;
    }
    setRoute("problem");
    setRouteNote(result.ok && "problem" in result.data && result.data.problem === "no_route" ? "No driving route between those places. Type the miles." : !result.ok && result.error.code === "busy" ? result.error.message : ROUTE_DOWN);
    if (!keep && !milesTyped.current) giveMiles("");
  }

  function setEnd(which: "from" | "to", place: TripEnd | null) {
    if (which === "from") setFrom(place);
    else setTo(place);
    const [a, b] = which === "from" ? [place, to] : [from, place];
    // Changing one end keeps nothing: the old miles belonged to the old places.
    if (place) void findRoute(a, b, false);
    else {
      routeAsked.current++;
      setRoute("idle");
      setRouteNote("");
    }
  }

  function swap() {
    setFrom(to);
    setTo(from);
    void findRoute(to, from, true);
  }

  async function locate(): Promise<TripEnd | { problem: string }> {
    if (practice) return { problem: "Practice doesn’t ask where you are. Search for a place instead." };
    const at = await currentPoint();
    if ("problem" in at) return at;
    here.current = at;
    const result = await lookupHere(at);
    if (result.ok && result.data.label) return { label: result.data.label, lat: result.data.lat, lon: result.data.lon };
    // The spot is kept whenever only the naming failed: the miles need no name.
    if (!result.ok && !["down", "busy"].includes(result.error.code)) return { problem: result.error.message };
    return { label: "", lat: at.lat, lon: at.lon, here: true };
  }

  /** A name typed for a spot changes no distance. */
  const nameEnd = (set: typeof setFrom) => (label: string) => set((end) => end && { ...end, label });

  const shortcuts = (other: TripEnd | null): Shortcut[] => {
    const out: Shortcut[] = [];
    if (church) out.push({ key: "church", label: "Church", place: { label: "Church", lat: church.lat, lon: church.lon } });
    if (home) out.push({ key: "home", label: "Home", place: { label: "Home", lat: null, lon: null } });
    for (const p of recentPlaces(data.trips, 3)) out.push({ key: `recent-${p.label}`, label: shortPlace(p.label), place: p });
    return out.filter((s) => s.place.label.toLowerCase() !== other?.label.toLowerCase());
  };
  /** The person's own places, which a search looks through first. */
  const mine = (other: TripEnd | null): TripEnd[] =>
    [
      ...(church ? [{ label: "Church", lat: church.lat, lon: church.lon }] : []),
      ...(home ? [{ label: "Home", lat: null, lon: null }] : []),
      ...recentPlaces(data.trips, 50),
    ].filter((p) => p.label.toLowerCase() !== other?.label.toLowerCase());
  const search = (q: string) => (practice?.search ?? lookupPlaces)(q, here.current);

  return { from, to, setFrom, setTo, miles, given, typeMiles, route, routeNote, spot, setEnd, swap, locate, nameEnd, shortcuts, mine, search };
}

export type TripRoute = ReturnType<typeof useTripRoute>;
