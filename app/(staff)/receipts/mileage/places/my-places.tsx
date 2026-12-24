"use client";

import { useRef, useState, useTransition } from "react";
import { Card } from "@/app/ui/card";
import type { FoundPlace, SavedPlace } from "@/src/access/receipts-mileage";
import type { ActionResult } from "@/src/core/result";
import type { TripEnd } from "@/src/receipts/trip-model";
import { ErrorBox, announceSaved } from "../../../roles/ui";
import { saveMyPlaceAction } from "../actions";
import { currentPoint, lookupHere, lookupPlaces } from "../lookup";
import { PlaceField } from "../place-field";

const NEEDS_STREET = "Pick your street address. A town alone can go in “Search near”.";

function Mine({ which, title, hint, saved }: { which: "home" | "area"; title: string; hint: string; saved: SavedPlace | null }) {
  const [error, setError] = useState("");
  const [, startTransition] = useTransition();
  const [picked, setPicked] = useState<TripEnd | null>(null);
  const found = useRef<FoundPlace[]>([]);
  const value = picked ?? saved;
  const [cleared, setCleared] = useState(false);

  async function search(q: string): Promise<ActionResult<FoundPlace[]>> {
    const result = await lookupPlaces(q, null, which === "area");
    if (result.ok) found.current = result.data;
    return result;
  }

  async function locate(): Promise<TripEnd | { problem: string }> {
    const at = await currentPoint();
    if ("problem" in at) return at;
    const result = await lookupHere(at);
    if (!result.ok) return { problem: result.error.message };
    // "Church" and "Home" are saved places already, never an address to save.
    if (!result.data.label || ["Church", "Home"].includes(result.data.label)) return { problem: "Couldn’t name this spot. Search for the address." };
    return { label: result.data.label, lat: result.data.lat, lon: result.data.lon };
  }

  function save(place: TripEnd | null) {
    setError("");
    if (place && which === "home" && found.current.some((f) => f.label === place.label && f.precision === "area")) return setError(NEEDS_STREET);
    startTransition(async () => {
      const result = await saveMyPlaceAction(which, place).catch(() => null);
      if (!result?.ok) return setError(result?.error.message ?? "Couldn't save. Check your connection and try again.");
      setPicked(place);
      setCleared(!place);
      announceSaved(place ? "Saved" : "Removed");
    });
  }

  return (
    <Card title={title}>
      <div className="flex flex-col gap-2">
        <p className="text-sm text-text-muted">{hint}</p>
        <PlaceField
          label={title}
          value={cleared ? null : value}
          onChange={(place) => (place ? save(place) : setCleared(true))}
          search={search}
          here={which === "home" ? locate : undefined}
        />
        {saved || picked ? (
          <button type="button" className="min-h-11 self-start text-sm font-semibold text-accent" onClick={() => save(null)}>
            Remove {title.toLowerCase()}
          </button>
        ) : null}
        {error ? <ErrorBox>{error}</ErrorBox> : null}
      </div>
    </Card>
  );
}

export function MyPlaces({ home, area }: { home: SavedPlace | null; area: SavedPlace | null }) {
  return (
    <>
      <Mine which="home" title="Home" saved={home} hint="Only you see this. A trip from or to home says “Home”, never the street." />
      <Mine which="area" title="Search near" saved={area} hint="A town or ZIP code. Places near it come first when you search." />
    </>
  );
}
