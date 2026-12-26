import type { FoundPlace, Here, RouteAnswer } from "@/data/access/receipts-mileage";
import type { ActionResult } from "@/data/core/result";

/** The browser's side of ./lookup/route.ts. A failed request reads as the search being down. */

const DOWN = "Search isn’t working right now. Your saved places still work, or type the place and the miles.";

async function ask<T>(body: Record<string, unknown>): Promise<ActionResult<T>> {
  try {
    const response = await fetch("/receipts/mileage/lookup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return (await response.json()) as ActionResult<T>;
  } catch {
    return { ok: false, error: { code: "down", message: DOWN } };
  }
}

export const lookupPlaces = (q: string, near: { lat: number; lon: number } | null, areasOnly = false) => ask<FoundPlace[]>({ kind: "search", q, near, areasOnly });
export const lookupHere = (point: { lat: number; lon: number }) => ask<Here>({ kind: "here", point });
export const lookupRoute = (from: { lat: number; lon: number }, to: { lat: number; lon: number }) => ask<RouteAnswer>({ kind: "route", from, to });

/** Whether the person has already let this site see where they are, so that looking asks nothing (story 21.12). */
export async function locationAllowed(): Promise<boolean> {
  try {
    return (await navigator.permissions.query({ name: "geolocation" })).state === "granted";
  } catch {
    return false;
  }
}

/** Where the phone is. Called from a tap on "Here", or on a new trip once `locationAllowed`. */
export function currentPoint(): Promise<{ lat: number; lon: number } | { problem: string }> {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve({ problem: "This browser can’t share your location." });
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lon: p.coords.longitude }),
      (e) => resolve({ problem: e.code === 1 ? "Location is off for this site. Turn it on in your browser, or search instead." : "Couldn’t get your location. Search instead." }),
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    );
  });
}
