/** Save at the foot of the trip form, and for a trip that exists: repeat it or delete it. */

import { useState } from "react";
import type { TripView } from "@/data/access/receipts-mileage";
import type { ActionResult } from "@/data/core/result";
import { formatCents } from "@/data/receipts/money";
import { ErrorBox } from "@/components/forms/form-messages";
import { deleteTripAction, repeatTripAction } from "./actions";
import { withPressId } from "./press-id";
import { big } from "./trip-styles";

export function TripButtons({ trip, handedIn, cents, error, pending, act }: {
  trip: TripView | undefined;
  handedIn: boolean;
  cents: number | null;
  error: string | undefined;
  pending: boolean;
  act: (run: () => Promise<ActionResult<unknown>>) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="flex flex-col gap-2 pt-4 max-[759px]:border-t max-[759px]:border-border max-[759px]:px-4 max-[759px]:pb-[max(1rem,env(safe-area-inset-bottom))] max-[759px]:pt-3">
      {error !== undefined ? <ErrorBox>{error}</ErrorBox> : null}
      <button type="submit" className={big("primary")} data-guide="save-trip" disabled={pending}>
        {pending ? "Saving…" : `${trip ? "Save changes" : "Save trip"}${cents === null ? "" : ` · ${formatCents(Math.round(cents))}`}`}
      </button>
      {trip ? (
        confirming ? (
          <div role="group" aria-labelledby="delete-question" className="flex flex-col gap-2 rounded-(--radius-lg) border border-border bg-surface p-3">
            <p id="delete-question" className="text-base font-semibold">
              Delete this trip?
            </p>
            {handedIn ? <p className="text-sm text-text-muted">It also leaves what you handed in. A PDF already made or emailed doesn’t change.</p> : null}
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className={big("danger")} disabled={pending} onClick={() => act(() => deleteTripAction(trip.id))}>
                Delete
              </button>
              <button type="button" className={big("secondary")} disabled={pending} onClick={() => setConfirming(false)}>
                Keep
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className={big("secondary")} disabled={pending} onClick={() => act(() => withPressId(`repeat ${trip.id}`, (pressId) => repeatTripAction(trip.id, pressId)))}>
              ↻ Repeat today
            </button>
            <button type="button" className={big("secondary")} disabled={pending} onClick={() => setConfirming(true)}>
              Delete trip
            </button>
          </div>
        )
      ) : null}
    </div>
  );
}
