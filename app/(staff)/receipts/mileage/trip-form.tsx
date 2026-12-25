"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import Link from "@/app/ui/link";
import { button, input } from "@/app/ui/styles";
import type { Mileage, TripView } from "@/src/access/receipts-mileage";
import type { ActionResult } from "@/src/core/result";
import { formatRate, parseMilesX100, rateForDate, tripCents } from "@/src/receipts/mileage";
import { formatCents } from "@/src/receipts/money";
import { PURPOSE_MAX, USUAL_NAME_MAX, recentPlaces, shortPlace, type TripEnd, type TripInput } from "@/src/receipts/trip-model";
import { ErrorBox, useChanged, useUnsavedGuard } from "../../roles/ui";
import { dayWords } from "../words";
import { addTripAction, changeTripAction, deleteTripAction, putBackTripAction, repeatTripAction } from "./actions";
import { miles as milesText } from "./format";
import { currentPoint, locationAllowed, lookupHere, lookupPlaces, lookupRoute } from "./lookup";
import { PlaceField, type Shortcut } from "./place-field";

const big = (variant: "primary" | "secondary" | "danger") => `${button({ variant })} min-h-12 w-full text-base`;
const pill = (on: boolean) =>
  `inline-flex min-h-11 items-center rounded-(--radius) border px-4 text-base ${on ? "border-text bg-text font-semibold text-surface" : "border-border-strong bg-surface text-text hover:bg-surface-subtle"}`;
const dot = (tone: string) => <span aria-hidden="true" className={`absolute left-4 top-5 size-3 rounded-full ${tone}`} />;
const dayBefore = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
const fieldError = "text-[13px] font-semibold text-danger-text";
const ROUTE_DOWN = "Couldn’t get the distance. Type the miles.";

/** Story 19.10: a made-up trip. Nothing is saved, and neither the map service nor the phone's location is asked. */
export type TripPractice = { start: Omit<TripInput, "date">; back: string; search: typeof lookupPlaces; route: typeof lookupRoute; onSave: () => void };

/**
 * A new trip, or one that may still be changed: not handed in, or handed in with Finance not in use (story 21.12),
 * when `pdfHref` is where its PDF can be made again. Miles are one way; a round trip doubles them.
 */
export function TripForm({ data, trip, practice, pdfHref }: { data: Mileage; trip?: TripView; practice?: TripPractice; pdfHref?: string }) {
  const handedIn = !!trip && trip.state !== "to_hand_in";
  const start = practice?.start;
  const router = useRouter();
  const [date, setDate] = useState(trip?.date ?? data.today);
  const [from, setFrom] = useState<TripEnd | null>(trip?.from ?? start?.from ?? null);
  const [to, setTo] = useState<TripEnd | null>(trip?.to ?? start?.to ?? null);
  const [miles, setMiles] = useState(trip ? String(trip.miles / 100) : (start?.miles ?? ""));
  /** The miles as the map gave them, or as they were: only other miles were typed. */
  const [given, setGiven] = useState(miles);
  const [roundTrip, setRoundTrip] = useState(trip?.roundTrip ?? start?.roundTrip ?? false);
  const [purpose, setPurpose] = useState(trip?.purpose ?? start?.purpose ?? "");
  const [asUsual, setAsUsual] = useState(false);
  const [usualName, setUsualName] = useState("");
  const [route, setRoute] = useState<"idle" | "busy" | "done" | "problem">("idle");
  const [routeNote, setRouteNote] = useState("");
  const [confirming, setConfirming] = useState(false);
  const yesterday = dayBefore(data.today);
  const [picking, setPicking] = useState(!!trip && trip.date !== data.today && trip.date !== dayBefore(data.today));
  const milesBox = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<{ message: string; fields: Record<string, string> } | null>(null);
  const [pending, startTransition] = useTransition();
  const [drafts, setDrafts] = useState({ from: "", to: "" });
  const changed = useChanged({ date, from, to, roundTrip, purpose, usualName: asUsual ? usualName : "", drafts });
  useUnsavedGuard((changed || miles !== given) && !practice && !pending, trip ? "Discard your changes to this trip?" : "Discard this unsaved trip?");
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
    if (practice) return practice.onSave();
    const values: TripInput = { date, miles, roundTrip, purpose, from: typedEnd(from, drafts.from), to: typedEnd(to, drafts.to) };
    const name = asUsual ? usualName : null;
    act(() => (trip ? changeTripAction(trip.id, values, name) : addTripAction(values, name)));
  }

  const oneWay = parseMilesX100(miles);
  const total = oneWay === null ? null : oneWay * (roundTrip ? 2 : 1);
  // A handed-in trip keeps the rate it was handed in at, unless it moves to another day.
  const rate = handedIn && date === trip.date && trip.rate !== null ? trip.rate : (rateForDate(data.rates, date)?.rate ?? null);
  const cents = total === null ? null : tripCents({ totalMilesX100: total, rate });
  const fields = error?.fields ?? {};

  return (
    <form onSubmit={save} noValidate className="mx-auto flex w-full max-w-[560px] flex-col max-[759px]:fixed max-[759px]:inset-x-0 max-[759px]:bottom-0 max-[759px]:top-[var(--practice-h,0px)] max-[759px]:z-40 max-[759px]:max-w-none max-[759px]:bg-bg">
      <div className="grid grid-cols-[1fr_auto_1fr] items-center max-[759px]:px-4 max-[759px]:pt-[max(0.5rem,env(safe-area-inset-top))]">
        <Link data-cancel href={practice?.back ?? "/receipts/mileage"} className="inline-flex min-h-11 items-center justify-self-start text-base font-semibold text-accent">
          Cancel
        </Link>
        <h1>{trip ? "Edit trip" : "Log a trip"}</h1>
        <span />
      </div>

      <div className="flex min-h-0 flex-col gap-4 pt-3 max-[759px]:flex-1 max-[759px]:overflow-y-auto max-[759px]:px-4 max-[759px]:pb-4">
        {handedIn ? (
          <div className="flex flex-col items-start gap-1 rounded-(--radius) bg-neutral-bg px-3 py-2 text-sm font-semibold text-neutral-text" data-testid="correcting">
            <p>{trip.handedInDay ? `Handed in ${dayWords(trip.handedInDay)}. ` : "Handed in. "}You can still correct it. A PDF already made or emailed doesn’t change.</p>
            <div className="flex flex-wrap items-center gap-x-4">
              {pdfHref ? (
                <Link href={pdfHref} className="inline-flex min-h-11 items-center underline">
                  Undo or get the PDF
                </Link>
              ) : null}
              <button type="button" className="min-h-11 underline" disabled={pending} onClick={() => act(() => putBackTripAction(trip.id))}>
                Put back to not handed in
              </button>
            </div>
          </div>
        ) : null}
        <div className="flex flex-col gap-1.5">
          <p className="text-sm font-semibold">Route</p>
          <div className="relative rounded-(--radius-lg) border border-border bg-surface shadow-card">
            <div className="relative py-3 pl-11 pr-16">
              {dot("bg-text-muted")}
              <PlaceField label="From" value={from} onChange={(p) => setEnd("from", p)} onName={nameEnd(setFrom)} error={fields.from} search={search} shortcuts={shortcuts(to)} here={locate} found={spot} mine={mine(to)} typed onDraft={(t) => setDrafts((d) => ({ ...d, from: t }))} />
            </div>
            <div className="relative border-t border-divider py-3 pl-11 pr-16">
              {dot("bg-accent")}
              <PlaceField label="To" value={to} onChange={(p) => setEnd("to", p)} onName={nameEnd(setTo)} error={fields.to} search={search} shortcuts={shortcuts(from)} here={locate} found={spot} mine={mine(from)} typed onDraft={(t) => setDrafts((d) => ({ ...d, to: t }))} />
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
                <button type="button" className={`${button({ variant: "secondary" })} min-h-11`} onClick={() => milesBox.current?.focus()}>
                  Change miles
                </button>
              </p>
            ) : null}
            {routeNote ? <p className="rounded-(--radius) bg-warning-bg px-3 py-2 text-sm font-semibold text-warning-text">{routeNote}</p> : null}
          </div>
        </div>

        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Miles, one way
          <input
            ref={milesBox}
            inputMode="decimal"
            className={`${input} min-h-12 text-2xl`}
            value={miles}
            placeholder="12.4"
            aria-invalid={fields.miles ? true : undefined}
            onChange={(e) => {
              milesTyped.current = true;
              setMiles(e.target.value);
            }}
          />
          {fields.miles ? <span role="alert" className={fieldError}>{fields.miles}</span> : null}
        </label>

        <div role="group" aria-label="One way or round trip" className="flex flex-wrap gap-2">
          <button type="button" aria-pressed={!roundTrip} className={pill(!roundTrip)} onClick={() => setRoundTrip(false)}>
            One way
          </button>
          <button type="button" aria-pressed={roundTrip} className={pill(roundTrip)} onClick={() => setRoundTrip(true)}>
            Round trip{roundTrip && total !== null ? ` · ${milesText(total).replace(/ miles?$/, "")} mi` : ""}
          </button>
        </div>
        <p data-testid="trip-amount" className="-mt-2 text-[13px] text-text-muted empty:hidden">
          {total === null || oneWay === null
            ? ""
            : `${roundTrip ? `${milesText(oneWay)} each way, ${milesText(total).replace(/ miles?$/, "")} in all` : milesText(total)} · ${
                cents === null ? "No mileage rate for this date yet. You can still save the trip." : `${formatCents(Math.round(cents))} at $${formatRate(rate!)} a mile`
              }`}
        </p>

        <div className="flex flex-col gap-1.5">
          <p id="trip-date" className="text-sm font-semibold">
            Date
          </p>
          <div role="group" aria-labelledby="trip-date" className="flex flex-wrap gap-2">
            {(
              [
                ["Today", data.today],
                ["Yesterday", yesterday],
              ] as const
            ).map(([name, day]) => (
              <button
                key={name}
                type="button"
                aria-pressed={!picking && date === day}
                className={pill(!picking && date === day)}
                onClick={() => {
                  setPicking(false);
                  setDate(day);
                }}
              >
                {name}
              </button>
            ))}
            <button type="button" aria-pressed={picking} className={pill(picking)} onClick={() => setPicking(true)}>
              Pick a date
            </button>
          </div>
          {picking ? (
            <input aria-label="Date of the trip" type="date" className={`${input} min-h-12 text-base`} value={date} max={data.today > date ? data.today : date} onChange={(e) => setDate(e.target.value)} aria-invalid={fields.date ? true : undefined} />
          ) : null}
          {fields.date ? <span role="alert" className={fieldError}>{fields.date}</span> : null}
        </div>

        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          What was it for?
          <input className={`${input} min-h-12 text-base`} maxLength={PURPOSE_MAX} placeholder="Hospital visit, youth lunch…" value={purpose} onChange={(e) => setPurpose(e.target.value)} />
          {fields.purpose ? <span role="alert" className={fieldError}>{fields.purpose}</span> : null}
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
              {fields.usualName ? <span role="alert" className={fieldError}>{fields.usualName}</span> : null}
            </label>
          ) : null}
        </div>
      </div>

      <div className="flex flex-col gap-2 pt-4 max-[759px]:border-t max-[759px]:border-border max-[759px]:px-4 max-[759px]:pb-[max(1rem,env(safe-area-inset-bottom))] max-[759px]:pt-3">
        {error ? <ErrorBox>{error.message}</ErrorBox> : null}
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
              <button type="button" className={big("secondary")} disabled={pending} onClick={() => act(() => repeatTripAction(trip.id))}>
                ↻ Repeat today
              </button>
              <button type="button" className={big("secondary")} disabled={pending} onClick={() => setConfirming(true)}>
                Delete trip
              </button>
            </div>
          )
        ) : null}
      </div>
    </form>
  );
}
