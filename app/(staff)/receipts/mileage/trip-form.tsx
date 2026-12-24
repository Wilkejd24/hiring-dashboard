"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import Link from "@/app/ui/link";
import { button, input } from "@/app/ui/styles";
import type { Mileage, TripView } from "@/src/access/receipts-mileage";
import type { ActionResult } from "@/src/core/result";
import { formatRate, parseMilesX100, rateForDate, tripCents } from "@/src/receipts/mileage";
import { formatCents } from "@/src/receipts/money";
import { PURPOSE_MAX, USUAL_NAME_MAX, recentPlaces, shortPlace, type TripEnd, type TripInput } from "@/src/receipts/trip-model";
import { ErrorBox } from "../../roles/ui";
import { addTripAction, changeTripAction, deleteTripAction, repeatTripAction } from "./actions";
import { miles as milesText } from "./format";
import { currentPoint, lookupHere, lookupPlaces, lookupRoute } from "./lookup";
import { PlaceField, type Shortcut } from "./place-field";

const big = (variant: "primary" | "secondary" | "danger") => `${button({ variant })} min-h-12 w-full text-base`;
const way = (on: boolean) => `min-h-12 flex-1 text-base font-semibold ${on ? "bg-accent-soft text-accent-soft-text" : "bg-surface text-text-muted"}`;
const ROUTE_DOWN = "Couldn’t get the distance. Type the miles.";

/** A new trip, or one that is still to hand in. Miles are one way; a round trip doubles them. */
export function TripForm({ data, trip }: { data: Mileage; trip?: TripView }) {
  const router = useRouter();
  const [date, setDate] = useState(trip?.date ?? data.today);
  const [from, setFrom] = useState<TripEnd | null>(trip?.from ?? null);
  const [to, setTo] = useState<TripEnd | null>(trip?.to ?? null);
  const [miles, setMiles] = useState(trip ? String(trip.miles / 100) : "");
  const [roundTrip, setRoundTrip] = useState(trip?.roundTrip ?? false);
  const [purpose, setPurpose] = useState(trip?.purpose ?? "");
  const [asUsual, setAsUsual] = useState(false);
  const [usualName, setUsualName] = useState("");
  const [route, setRoute] = useState<"idle" | "busy" | "done" | "problem">("idle");
  const [routeNote, setRouteNote] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<{ message: string; fields: Record<string, string> } | null>(null);
  const [pending, startTransition] = useTransition();
  const drafts = useRef({ from: "", to: "" });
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

  async function findRoute(a: TripEnd | null, b: TripEnd | null, keep: boolean) {
    const asked = ++routeAsked.current;
    milesTyped.current = false;
    const [start, end] = [point(a), point(b)];
    setRouteNote("");
    if (!start || !end) {
      setRoute("idle");
      if (!keep) setMiles("");
      return;
    }
    setRoute("busy");
    const result = await lookupRoute(start, end);
    if (asked !== routeAsked.current) return;
    if (result.ok && "miles" in result.data) {
      setRoute("done");
      if (!milesTyped.current) setMiles(String(result.data.miles));
      return;
    }
    setRoute("problem");
    setRouteNote(result.ok && "problem" in result.data && result.data.problem === "no_route" ? "No driving route between those places. Type the miles." : !result.ok && result.error.code === "busy" ? result.error.message : ROUTE_DOWN);
    if (!keep && !milesTyped.current) setMiles("");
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
    const at = await currentPoint();
    if ("problem" in at) return at;
    here.current = at;
    const result = await lookupHere(at);
    if (!result.ok) return { problem: result.error.message };
    const found = result.data;
    if (!found.label) return { problem: "Couldn’t name this spot. Search for the place instead." };
    return { label: found.label, lat: found.lat, lon: found.lon };
  }

  const shortcuts = (other: TripEnd | null): Shortcut[] => {
    const out: Shortcut[] = [];
    if (church) out.push({ key: "church", label: "Church", place: { label: "Church", lat: church.lat, lon: church.lon } });
    if (home) out.push({ key: "home", label: "Home", place: { label: "Home", lat: null, lon: null } });
    for (const p of recentPlaces(data.trips, 3)) out.push({ key: `recent-${p.label}`, label: shortPlace(p.label), place: p });
    return out.filter((s) => s.place.label.toLowerCase() !== other?.label.toLowerCase());
  };
  const search = (q: string) => lookupPlaces(q, here.current);

  // What is still in a place's box counts as typed, so nothing the person wrote is dropped on save.
  const typedEnd = (end: TripEnd | null, draft: string) => end ?? (draft.trim() ? { label: draft.trim(), lat: null, lon: null } : null);

  function act(run: () => Promise<ActionResult<unknown>>) {
    setError(null);
    startTransition(async () => {
      const result = await run().catch(() => null);
      if (!result) return setError({ message: "Couldn't save. Check your connection and try again.", fields: {} });
      if (!result.ok) return setError({ message: result.error.message, fields: result.error.fields ?? {} });
      router.push("/receipts/mileage");
    });
  }

  function save(e: React.FormEvent) {
    e.preventDefault();
    const values: TripInput = { date, miles, roundTrip, purpose, from: typedEnd(from, drafts.current.from), to: typedEnd(to, drafts.current.to) };
    const name = asUsual ? usualName : null;
    act(() => (trip ? changeTripAction(trip.id, values, name) : addTripAction(values, name)));
  }

  const oneWay = parseMilesX100(miles);
  const total = oneWay === null ? null : oneWay * (roundTrip ? 2 : 1);
  const rate = rateForDate(data.rates, date);
  const cents = total === null ? null : tripCents({ totalMilesX100: total, rate: rate?.rate ?? null });
  const fields = error?.fields ?? {};

  return (
    <form onSubmit={save} className="mx-auto flex w-full max-w-[560px] flex-col gap-4" noValidate>
      <div className="flex items-baseline justify-between gap-3">
        <h1>{trip ? "Change trip" : "Log a trip"}</h1>
        <Link href="/receipts/mileage" className="inline-flex min-h-11 items-center text-base font-semibold text-accent">
          Cancel
        </Link>
      </div>

      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        Date
        <input type="date" className={`${input} min-h-12 text-base`} value={date} max={data.today > date ? data.today : date} onChange={(e) => setDate(e.target.value)} aria-invalid={fields.date ? true : undefined} />
        {fields.date ? <span role="alert" className="text-[13px] text-danger-text">{fields.date}</span> : null}
      </label>

      <PlaceField label="From" value={from} onChange={(p) => setEnd("from", p)} search={search} shortcuts={shortcuts(to)} here={locate} typed onDraft={(t) => (drafts.current.from = t)} />
      <PlaceField label="To" value={to} onChange={(p) => setEnd("to", p)} search={search} shortcuts={shortcuts(from)} here={locate} typed onDraft={(t) => (drafts.current.to = t)} />
      {from && to ? (
        <button type="button" className="min-h-11 self-start text-sm font-semibold text-accent" onClick={swap}>
          Swap From and To
        </button>
      ) : null}

      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        Miles, one way
        <input
          inputMode="decimal"
          className={`${input} min-h-12 text-lg`}
          value={miles}
          placeholder="12.4"
          aria-invalid={fields.miles ? true : undefined}
          onChange={(e) => {
            milesTyped.current = true;
            setMiles(e.target.value);
          }}
        />
        {fields.miles ? <span role="alert" className="text-[13px] text-danger-text">{fields.miles}</span> : null}
      </label>
      <p role="status" className="-mt-2 text-[13px] text-text-muted empty:hidden">
        {route === "busy" ? "Finding the distance…" : route === "done" ? "Driving miles filled in. Change them if you drove another way." : routeNote}
      </p>

      <div role="group" aria-label="One way or round trip" className="flex overflow-hidden rounded-(--radius) border border-border-strong">
        <button type="button" aria-pressed={!roundTrip} className={way(!roundTrip)} onClick={() => setRoundTrip(false)}>
          One way
        </button>
        <button type="button" aria-pressed={roundTrip} className={way(roundTrip)} onClick={() => setRoundTrip(true)}>
          Round trip
        </button>
      </div>

      <div data-testid="trip-amount" className="rounded-(--radius-lg) border border-border bg-surface px-4 py-3 shadow-card">
        {total === null || oneWay === null ? (
          <p className="text-sm text-text-muted">The amount shows once there are miles.</p>
        ) : (
          <>
            <p className="text-sm font-semibold text-text-muted">{roundTrip ? `${milesText(oneWay)} each way, ${milesText(total).replace(/ miles?$/, "")} in all` : milesText(total)}</p>
            {cents === null ? (
              <p className="text-base font-semibold">No mileage rate for this date yet. You can still save the trip.</p>
            ) : (
              <>
                <p className="text-3xl font-bold tabular-nums">{formatCents(Math.round(cents))}</p>
                <p className="text-[13px] text-text-muted">at ${formatRate(rate!.rate)} a mile</p>
              </>
            )}
          </>
        )}
      </div>

      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        What was it for?
        <input className={`${input} min-h-12 text-base`} maxLength={PURPOSE_MAX} placeholder="Hospital visit, youth lunch…" value={purpose} onChange={(e) => setPurpose(e.target.value)} />
        {fields.purpose ? <span role="alert" className="text-[13px] text-danger-text">{fields.purpose}</span> : null}
      </label>

      <div className="flex flex-col gap-2">
        <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
          <input type="checkbox" className="size-5 accent-accent" checked={asUsual} onChange={(e) => setAsUsual(e.target.checked)} />
          Save as a usual trip
        </label>
        {asUsual ? (
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            Name for this usual trip
            <input className={`${input} min-h-12 text-base`} maxLength={USUAL_NAME_MAX} value={usualName} onChange={(e) => setUsualName(e.target.value)} aria-invalid={fields.usualName ? true : undefined} />
            {fields.usualName ? <span role="alert" className="text-[13px] text-danger-text">{fields.usualName}</span> : null}
          </label>
        ) : null}
      </div>

      {error ? <ErrorBox>{error.message}</ErrorBox> : null}
      <button type="submit" className={big("primary")} disabled={pending}>
        {pending ? "Saving…" : trip ? "Save changes" : "Save trip"}
      </button>

      {trip ? (
        confirming ? (
          <div role="group" aria-labelledby="delete-question" className="flex flex-col gap-2 rounded-(--radius-lg) border border-border bg-surface p-4">
            <p id="delete-question" className="text-base font-semibold">
              Delete this trip?
            </p>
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
            <button type="button" className={big("secondary")} disabled={pending} onClick={() => act(() => repeatTripAction(trip.id))}>
              Repeat today
            </button>
            <button type="button" className={big("secondary")} disabled={pending} onClick={() => setConfirming(true)}>
              Delete trip
            </button>
          </div>
        )
      ) : null}
    </form>
  );
}
