"use client";

import { useState } from "react";
import { Card } from "@/components/display/card";
import type { SavedPlace } from "@/data/access/receipts-setup";
import { PlaceField } from "@/components/receipts/place-field";
import { ErrorBox } from "@/components/forms/form-messages";
import { searchChurchPlacesAction, setChurchPlaceAction } from "./actions";
import { useSave } from "@/components/forms/use-save";

/** Story 21.3: the church's address, the "Church" shortcut everyone gets when logging a trip. */
export function ChurchPlace({ church }: { church: SavedPlace | null }) {
  const [changing, setChanging] = useState(false);
  const { save, error } = useSave();
  return (
    <Card>
      <div className="flex max-w-[60ch] flex-col gap-3">
        <p className="text-sm text-text-muted">Everyone sees “Church” as a one-tap place when they log a trip.</p>
        <PlaceField
          label="Address"
          value={changing ? null : church}
          onChange={(place) => {
            if (!place) return setChanging(true);
            save(() => setChurchPlaceAction(place), "Saved", () => setChanging(false));
          }}
          search={searchChurchPlacesAction}
        />
        {church ? (
          <button type="button" className="min-h-11 self-start text-sm font-semibold text-accent" onClick={() => save(() => setChurchPlaceAction(null), "Removed")}>
            Remove church address
          </button>
        ) : null}
        {error ? <ErrorBox>{error.message}</ErrorBox> : null}
      </div>
    </Card>
  );
}
