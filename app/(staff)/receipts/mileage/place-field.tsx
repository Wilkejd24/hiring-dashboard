"use client";

import { useEffect, useId, useRef, useState } from "react";
import { MapPin } from "@/components/icons/icons";
import { input } from "@/components/controls/styles";
import type { FoundPlace } from "@/data/access/receipts-mileage";
import type { ActionResult } from "@/data/core/result";
import { shortPlace, type TripEnd } from "@/data/receipts/trip-model";

export type Shortcut = { key: string; label: string; place: TripEnd };

const chip =
  "inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-(--radius) border border-border-strong bg-surface px-3.5 text-sm font-semibold text-text hover:bg-surface-subtle disabled:opacity-50";
const row = "flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left hover:bg-surface-subtle";

/**
 * One place: searched as the person types, or picked from a shortcut. `typed` lets a place be used as written, with no
 * point; `onDraft` tells the form what is still in the box, so a place typed and not picked is not lost.
 */
export function PlaceField({
  label,
  value,
  onChange,
  search,
  shortcuts = [],
  here,
  found: spot = null,
  mine = [],
  typed = false,
  onDraft,
  onName,
  error,
  hint,
}: {
  label: string;
  value: TripEnd | null;
  onChange: (place: TripEnd | null) => void;
  search: (q: string) => Promise<ActionResult<FoundPlace[]>>;
  shortcuts?: Shortcut[];
  /** Asks the phone where it is, when tapped. */
  here?: () => Promise<TripEnd | { problem: string }>;
  /** Where the person is, already looked up (story 21.12). */
  found?: TripEnd | null;
  /** The person's own places: those that match are listed before the search's, as in the old app. */
  mine?: TripEnd[];
  typed?: boolean;
  onDraft?: (text: string) => void;
  /** What was typed to name a spot "Here" could not name. */
  onName?: (name: string) => void;
  error?: string;
  hint?: string;
}) {
  const id = useId();
  const [q, setQ] = useState("");
  const [answer, setAnswer] = useState<{ q: string; places: FoundPlace[]; problem: string } | null>(null);
  const [locating, setLocating] = useState(false);
  const [hereProblem, setHereProblem] = useState("");
  const latest = useRef(search);
  const nameBox = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (error) nameBox.current?.focus();
  }, [error]);
  useEffect(() => {
    latest.current = search;
  });
  const text = q.trim().replace(/\s+/g, " ");

  // Two letters and a short pause. An answer to older text is dropped.
  useEffect(() => {
    if (text.length < 2) return;
    let stale = false;
    const timer = setTimeout(async () => {
      const result = await latest.current(text);
      if (!stale) setAnswer({ q: text, places: result.ok ? result.data : [], problem: result.ok ? "" : result.error.message });
    }, 300);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [text]);

  const type = (next: string) => {
    setQ(next);
    onDraft?.(next);
  };
  const pick = (place: TripEnd) => {
    type("");
    setHereProblem("");
    onChange(place);
  };
  async function locate() {
    if (!here) return;
    setLocating(true);
    setHereProblem("");
    const found = await here();
    setLocating(false);
    if ("problem" in found) setHereProblem(found.problem);
    else pick(found);
  }

  if (value) {
    return (
      <div role="group" aria-label={label} className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold">{label}</span>
        <div className="flex min-h-14 items-center gap-3 rounded-(--radius) border border-border bg-surface py-2 pl-3 pr-2">
          {/* No pin for an unnamed spot: "Current location" needs the room to stay on one line. */}
          {value.here ? null : <MapPin size={18} className="shrink-0 text-text-muted" />}
          <span className="min-w-0 flex-1">
            <span className={`block text-base font-semibold ${value.here ? "" : "truncate"}`}>{value.here ? "Current location" : shortPlace(value.label)}</span>
            {!value.here && value.label !== shortPlace(value.label) ? <span className="block truncate text-[13px] text-text-muted">{value.label}</span> : null}
          </span>
          <button type="button" className="min-h-11 shrink-0 px-2 text-sm font-semibold text-accent" aria-label={`Change ${label}`} onClick={() => onChange(null)}>
            Change
          </button>
        </div>
        {value.here ? (
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            What is this place?
            <input
              ref={nameBox}
              className={`${input} min-h-12 text-base`}
              maxLength={200}
              autoComplete="off"
              enterKeyHint="done"
              value={value.label}
              aria-invalid={error ? true : undefined}
              onChange={(e) => onName?.(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.preventDefault();
              }}
            />
          </label>
        ) : null}
        {error ? <p role="alert" className="text-[13px] font-semibold text-danger-text">{error}</p> : null}
      </div>
    );
  }

  const own = text ? mine.filter((p) => p.label.toLowerCase().includes(text.toLowerCase())).slice(0, 5) : [];
  const found = text.length >= 2 && answer?.q === text ? answer : null;
  const near = found?.places.filter((p) => !p.far) ?? [];
  const far = found?.places.filter((p) => p.far) ?? [];
  const options = (places: FoundPlace[]) =>
    places.map((p) => (
      <li key={`${p.label}|${p.lat}|${p.lon}`} className="border-t border-divider first:border-t-0">
        <button type="button" className={row} onClick={() => pick({ label: p.label, lat: p.lat, lon: p.lon })}>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-base font-semibold">{p.name}</span>
            {p.address ? <span className="block truncate text-[13px] text-text-muted">{p.address}</span> : null}
          </span>
          {p.away !== null ? <span className="shrink-0 text-[13px] text-text-muted">{p.away.toFixed(1)} mi</span> : null}
        </button>
      </li>
    ));

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      <input
        id={id}
        className={`${input} min-h-12 text-base`}
        placeholder="Search a place or address"
        autoComplete="off"
        enterKeyHint="search"
        value={q}
        aria-invalid={error ? true : undefined}
        onChange={(e) => type(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.preventDefault();
          if (e.key === "Escape") type("");
        }}
      />
      {hint ? <p className="text-[13px] text-text-muted">{hint}</p> : null}
      {error ? <p role="alert" className="text-[13px] font-semibold text-danger-text">{error}</p> : null}
      {!text && (here || shortcuts.length > 0) ? (
        <div role="group" aria-label={`Shortcuts for ${label}`} className="flex flex-wrap gap-2">
          {here ? (
            <button type="button" className={chip} onClick={spot ? () => pick(spot) : locate} disabled={locating}>
              <span className="truncate">{locating ? "Finding you…" : spot ? `Here · ${shortPlace(spot.label)}` : "Here"}</span>
            </button>
          ) : null}
          {shortcuts.map((s) => (
            <button key={s.key} type="button" className={chip} onClick={() => pick(s.place)}>
              <span className="truncate">{s.label}</span>
            </button>
          ))}
        </div>
      ) : null}
      {hereProblem ? <p role="alert" className="text-[13px] font-semibold text-warning-text">{hereProblem}</p> : null}
      {own.length > 0 ? (
        <div data-testid="my-places" className="overflow-hidden rounded-(--radius-lg) border border-border bg-surface shadow-card">
          <p className="bg-surface-subtle px-4 py-1.5 text-[13px] font-semibold text-text-muted">Your places</p>
          <ul>
            {own.map((p) => (
              <li key={p.label} className="border-t border-divider">
                <button type="button" className={row} onClick={() => pick(p)}>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-base font-semibold">{shortPlace(p.label)}</span>
                    {p.label !== shortPlace(p.label) ? <span className="block truncate text-[13px] text-text-muted">{p.label}</span> : null}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {text.length >= 2 ? (
        <div data-testid="place-results" className="overflow-hidden rounded-(--radius-lg) border border-border bg-surface shadow-card">
          {!found ? <p role="status" className="px-4 py-3 text-sm text-text-muted">Searching…</p> : null}
          {found?.problem ? <p role="alert" className="px-4 py-3 text-sm text-warning-text">{found.problem}</p> : null}
          {found && !found.problem && found.places.length === 0 ? <p role="status" className="px-4 py-3 text-sm">No places match “{text}”. Check the spelling, or try the street address.</p> : null}
          {near.length > 0 ? <ul>{options(near)}</ul> : null}
          {far.length > 0 ? (
            <>
              <p className="border-t border-divider bg-surface-subtle px-4 py-1.5 text-[13px] font-semibold text-text-muted">Farther away</p>
              <ul>{options(far)}</ul>
            </>
          ) : null}
          {typed ? (
            <button type="button" className={`${row} border-t border-divider`} onClick={() => pick({ label: text, lat: null, lon: null })}>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-base font-semibold">Use “{text}” as typed</span>
                <span className="block text-[13px] text-text-muted">Then enter the miles yourself</span>
              </span>
            </button>
          ) : null}
          <p className="border-t border-divider px-4 py-1.5 text-xs text-text-muted">Places you search are sent to our map service. © OpenStreetMap contributors</p>
        </div>
      ) : null}
    </div>
  );
}
