/** From and To with the swap between them, and what the map said about the distance. */

import { button } from "@/components/controls/styles";
import { miles as milesText } from "../mileage-format";
import { PlaceField } from "@/components/receipts/place-field";
import type { TripRoute } from "./use-trip-route";

const dot = (tone: string) => <span aria-hidden="true" className={`absolute left-4 top-5 size-3 rounded-full ${tone}`} />;

export function TripRouteCard({ places, fields, oneWay, onDraft, onChangeMiles }: {
  places: TripRoute;
  fields: Record<string, string>;
  oneWay: number | null;
  /** What is being typed in a place's box. */
  onDraft: (end: "from" | "to", text: string) => void;
  onChangeMiles: () => void;
}) {
  const { from, to, setFrom, setTo, route, routeNote, spot, setEnd, swap, locate, nameEnd, shortcuts, mine, search } = places;
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-sm font-semibold">Route</p>
      <div className="relative rounded-(--radius-lg) border border-border bg-surface shadow-card">
        <div className="relative py-3 pl-11 pr-16">
          {dot("bg-text-muted")}
          <PlaceField label="From" value={from} onChange={(p) => setEnd("from", p)} onName={nameEnd(setFrom)} error={fields.from} search={search} shortcuts={shortcuts(to)} here={locate} found={spot} mine={mine(to)} typed onDraft={(t) => onDraft("from", t)} />
        </div>
        <div className="relative border-t border-divider py-3 pl-11 pr-16">
          {dot("bg-accent")}
          <PlaceField label="To" value={to} onChange={(p) => setEnd("to", p)} onName={nameEnd(setTo)} error={fields.to} search={search} shortcuts={shortcuts(from)} here={locate} found={spot} mine={mine(from)} typed onDraft={(t) => onDraft("to", t)} />
        </div>
        <button
          type="button"
          aria-label="Swap From and To"
          disabled={!from && !to}
          onClick={swap}
          className="absolute right-3 top-9 grid size-11 place-items-center rounded-full border border-border bg-surface-sunken text-lg disabled:opacity-50"
        >
          ⇅
        </button>
      </div>
      <div role="status" className="empty:hidden">
        {route === "busy" ? <p className="text-sm text-text-muted">Finding the distance…</p> : null}
        {route === "done" && oneWay !== null ? (
          <p className="flex items-center justify-between gap-3 rounded-(--radius) bg-success-bg py-1 pl-3 pr-1 text-sm font-semibold text-success-text">
            <span>{milesText(oneWay).replace(/ miles?$/, "")} mi by road, one way</span>
            <button type="button" className={`${button({ variant: "secondary" })} min-h-11`} onClick={onChangeMiles}>
              Change miles
            </button>
          </p>
        ) : null}
        {routeNote ? <p className="rounded-(--radius) bg-warning-bg px-3 py-2 text-sm font-semibold text-warning-text">{routeNote}</p> : null}
      </div>
    </div>
  );
}
