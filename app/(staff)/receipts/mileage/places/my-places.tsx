"use client";

import { useRef, useState, useTransition } from "react";
import { Card } from "@/components/display/card";
import { button } from "@/components/controls/styles";
import type { FoundPlace, SavedPlace } from "@/data/access/receipts-mileage";
import type { ActionResult } from "@/data/core/result";
import type { TripEnd } from "@/data/receipts/trip-model";
import { ErrorBox } from "@/components/forms/form-messages";
import { announceSaved } from "@/components/display/saved-message";
import { saveMyPlaceAction } from "../actions";
import { currentPoint, lookupHere, lookupPlaces } from "../lookup";
import { PlaceField } from "@/components/receipts/place-field";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

const SEARCH_DOWN = "Place search isn’t answering. Try again in a minute.";
const NEEDS_STREET = "Pick your street address. A town alone can go in “Search near”.";

function Mine({ which, title, hint, saved }: { which: "home" | "area"; title: string; hint: string; saved: SavedPlace | null }) {
  const [error, setError] = useState("");
  const [, startTransition] = useTransition();
  const [picked, setPicked] = useState<TripEnd | null>(null);
  const found = useRef<FoundPlace[]>([]);
  const value = picked ?? saved;
  const [cleared, setCleared] = useState(false);
  const [changing, setChanging] = useState(false);
  const shown = cleared ? null : value;

  async function search(q: string): Promise<ActionResult<FoundPlace[]>> {
    const result = await lookupPlaces(q, null, which === "area");
    if (result.ok) found.current = result.data;
    // There are no miles to type here, so the trip form's advice doesn't fit.
    else if (result.error.code === "down") return { ok: false, error: { ...result.error, message: SEARCH_DOWN } };
    return result;
  }

  async function locate(): Promise<TripEnd | { problem: string }> {
    const at = await currentPoint();
    if ("problem" in at) return at;
    const result = await lookupHere(at);
    if (!result.ok) return { problem: result.error.message };
    if (result.data.down) return { problem: "The place service isn’t answering. Search for the address." };
    if (!result.data.label) return { problem: "No address found here. Search for the address." };
    // "Church" and "Home" are saved places already, never an address to save.
    if (["Church", "Home"].includes(result.data.label)) return { problem: "That is a saved place. Search for the address." };
    return { label: result.data.label, lat: result.data.lat, lon: result.data.lon };
  }

  function save(place: TripEnd | null) {
    setError("");
    if (place && which === "home" && found.current.some((f) => f.label === place.label && f.precision === "area")) return setError(NEEDS_STREET);
    startTransition(async () => {
      const result = await saveMyPlaceAction(which, place).catch(() => null);
      if (!result?.ok) return setError(result?.error.message ?? COULD_NOT_SAVE);
      setPicked(place);
      setChanging(false);
      setCleared(!place);
      announceSaved(place ? "Saved" : "Removed");
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <Card title={title}>
        <div className="flex flex-col gap-2">
          {shown && !changing ? (
            <>
              <p className="text-sm font-semibold text-text-muted">Saved · private</p>
              <p className="text-base">{shown.label}</p>
              <p className="text-sm text-text-muted">{hint}</p>
              <button type="button" className={`${button({ variant: "primary" })} min-h-12 w-full`} aria-label={`Change ${title}`} onClick={() => setChanging(true)}>
                Change
              </button>
            </>
          ) : (
            <>
              <p className="text-sm text-text-muted">{hint}</p>
              <PlaceField label={title} value={null} onChange={(place) => place && save(place)} search={search} here={which === "home" ? locate : undefined} />
              {changing ? (
                <button type="button" className={`${button({ variant: "ghost" })} min-h-11 self-start`} onClick={() => setChanging(false)}>
                  Keep the saved one
                </button>
              ) : null}
            </>
          )}
          {error ? <ErrorBox>{error}</ErrorBox> : null}
        </div>
      </Card>
      {shown ? (
        <button type="button" className={`${button({ variant: "secondary" })} min-h-12 w-full`} onClick={() => save(null)}>
          Remove {title.toLowerCase()}
        </button>
      ) : null}
    </div>
  );
}

export function MyPlaces({ home, area }: { home: SavedPlace | null; area: SavedPlace | null }) {
  return (
    <>
      <Mine which="home" title="Home address" saved={home} hint="Only you see this. A trip from or to home says “Home”, never the street." />
      <Mine which="area" title="Search near" saved={area} hint="A town or ZIP code. Places near it come first when you search." />
    </>
  );
}
