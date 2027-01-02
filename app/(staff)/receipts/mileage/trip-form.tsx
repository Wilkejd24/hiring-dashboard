"use client";

/** The form that logs a trip or corrects one. */

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import Link from "@/components/controls/link";
import { input } from "@/components/controls/styles";
import type { Mileage, TripView } from "@/data/access/receipts-mileage";
import type { ActionResult } from "@/data/core/result";
import { formatRate, parseMilesX100, rateForDate, tripCents } from "@/data/receipts/mileage";
import { formatCents } from "@/data/receipts/money";
import { PURPOSE_MAX, USUAL_NAME_MAX, type TripEnd, type TripInput } from "@/data/receipts/trip-model";
import { useChanged, useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { dayWords } from "@/components/receipts/words";
import { addTripAction, changeTripAction, putBackTripAction } from "./actions";
import { miles as milesText } from "../mileage-format";
import { lookupPlaces, lookupRoute } from "./lookup";
import { useTripRoute } from "./use-trip-route";
import { TripRouteCard } from "./trip-route-card";
import { dayBefore, TripDateField } from "./trip-date-field";
import { TripButtons } from "./trip-buttons";
import { fieldError, pill } from "./trip-styles";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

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
  const places = useTripRoute(data, trip, practice);
  const { from, to, miles, given } = places;
  const [roundTrip, setRoundTrip] = useState(trip?.roundTrip ?? start?.roundTrip ?? false);
  const [purpose, setPurpose] = useState(trip?.purpose ?? start?.purpose ?? "");
  const [asUsual, setAsUsual] = useState(false);
  const [usualName, setUsualName] = useState("");
  const [picking, setPicking] = useState(!!trip && trip.date !== data.today && trip.date !== dayBefore(data.today));
  const milesBox = useRef<HTMLInputElement>(null);
  // A new trip's id, the same for every try of this one save.
  const newId = useRef("");
  const [error, setError] = useState<{ message: string; fields: Record<string, string> } | null>(null);
  const [pending, startTransition] = useTransition();
  const [drafts, setDrafts] = useState({ from: "", to: "" });
  const changed = useChanged({ date, from, to, roundTrip, purpose, usualName: asUsual ? usualName : "", drafts });
  useUnsavedGuard((changed || miles !== given) && !practice && !pending, trip ? "Discard your changes to this trip?" : "Discard this unsaved trip?");

  // What is still in a place's box counts as typed, so nothing the person wrote is dropped on save.
  const typedEnd = (end: TripEnd | null, draft: string) => end ?? (draft.trim() ? { label: draft.trim(), lat: null, lon: null } : null);

  function act(run: () => Promise<ActionResult<unknown>>) {
    setError(null);
    startTransition(async () => {
      const result = await run().catch(() => null);
      if (!result) return setError({ message: COULD_NOT_SAVE, fields: {} });
      if (!result.ok) return setError({ message: result.error.message, fields: result.error.fields ?? {} });
      newId.current = "";
      router.push("/receipts/mileage");
    });
  }

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (practice) return practice.onSave();
    const values: TripInput = { date, miles, roundTrip, purpose, from: typedEnd(from, drafts.from), to: typedEnd(to, drafts.to) };
    const name = asUsual ? usualName : null;
    newId.current ||= crypto.randomUUID();
    act(() => (trip ? changeTripAction(trip.id, values, name) : addTripAction(values, name, newId.current)));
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
        <TripRouteCard places={places} fields={fields} oneWay={oneWay} onDraft={(end, t) => setDrafts((d) => ({ ...d, [end]: t }))} onChangeMiles={() => milesBox.current?.focus()} />
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Miles, one way
          <input
            ref={milesBox}
            inputMode="decimal"
            className={`${input} min-h-12 text-2xl`}
            value={miles}
            placeholder="12.4"
            aria-invalid={fields.miles ? true : undefined}
            onChange={(e) => places.typeMiles(e.target.value)}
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
        <TripDateField today={data.today} date={date} setDate={setDate} picking={picking} setPicking={setPicking} error={fields.date} />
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
      <TripButtons trip={trip} handedIn={handedIn} cents={cents} error={error?.message} pending={pending} act={act} />
    </form>
  );
}
