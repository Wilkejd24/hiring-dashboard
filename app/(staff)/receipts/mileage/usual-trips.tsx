"use client";

import { useState, useTransition } from "react";
import { Card } from "@/components/display/card";
import { button, input } from "@/components/controls/styles";
import type { UsualTrip } from "@/data/access/receipts-mileage";
import type { ActionResult } from "@/data/core/result";
import { USUAL_NAME_MAX, routeLine } from "@/data/receipts/trip-model";
import { ErrorBox } from "@/components/forms/form-messages";
import { announceSaved } from "@/components/display/saved-message";
import { useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { addUsualTripAction, removeUsualTripAction, renameUsualTripAction } from "./actions";
import { miles } from "../mileage-format";
import { withPressId } from "./press-id";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

const detail = (u: UsualTrip) => [routeLine(u.from, u.to), miles(u.miles * (u.roundTrip ? 2 : 1)), u.roundTrip ? "round trip" : ""].filter(Boolean).join(" · ");

/** One tap adds a usual trip for today. "Edit" turns the same list into renaming and removing. */
export function UsualTrips({ usual }: { usual: UsualTrip[] }) {
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  const renamed = usual.some((u) => names[u.id] !== undefined && names[u.id]!.trim() !== u.name);
  const mayClose = useUnsavedGuard(editing && renamed && !pending, "Discard your changes to these names?");

  function act(run: () => Promise<ActionResult<unknown>>, done: string, after?: () => void) {
    setError("");
    startTransition(async () => {
      const result = await run().catch(() => null);
      if (!result) return setError(COULD_NOT_SAVE);
      if (!result.ok) return setError(result.error.fields?.usualName ?? result.error.message);
      announceSaved(done);
      after?.();
    });
  }

  return (
    <Card
      title="Usual trips"
      bodyClassName="p-0"
      data-testid="usual-trips"
      actions={
        <button type="button" className={button({ variant: "ghost", size: "sm" })} onClick={() => { if (!mayClose()) return; setEditing(!editing); setRemoving(null); setNames({}); setError(""); }}>
          {editing ? "Done" : "Edit"}
        </button>
      }
    >
      {error ? (
        <div className="p-3">
          <ErrorBox>{error}</ErrorBox>
        </div>
      ) : null}
      <ul>
        {usual.map((u) => (
          <li key={u.id} data-testid="usual-row" className="flex flex-wrap items-center gap-3 border-t border-divider px-4 py-3 first:border-t-0">
            {editing ? (
              <form
                className="flex w-full flex-wrap items-end gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  act(() => renameUsualTripAction(u.id, names[u.id] ?? u.name), "Renamed");
                }}
              >
                <label className="min-w-0 flex-1 basis-40 text-sm font-semibold">
                  <span className="sr-only">Name of {u.name}</span>
                  <input className={`${input} min-h-11`} maxLength={USUAL_NAME_MAX} value={names[u.id] ?? u.name} onChange={(e) => setNames({ ...names, [u.id]: e.target.value })} />
                </label>
                <button type="submit" className={button({ variant: "secondary" })} disabled={pending} aria-label={`Rename ${u.name}`}>
                  Rename
                </button>
                {removing === u.id ? (
                  <button type="button" className={button({ variant: "danger" })} disabled={pending} onClick={() => act(() => removeUsualTripAction(u.id), "Removed", () => setRemoving(null))}>
                    Remove it
                  </button>
                ) : (
                  <button type="button" className={button({ variant: "ghost" })} aria-label={`Remove ${u.name}`} onClick={() => setRemoving(u.id)}>
                    Remove
                  </button>
                )}
              </form>
            ) : (
              <>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-base font-semibold">{u.name}</span>
                  <span className="block text-[13px] text-text-muted">{detail(u)}</span>
                </span>
                <button type="button" className={`${button({ variant: "secondary" })} min-h-11`} disabled={pending} aria-label={`Add ${u.name} for today`} onClick={() => act(() => withPressId(`usual ${u.id}`, (pressId) => addUsualTripAction(u.id, pressId)), "Trip added for today")}>
                  Add
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}
