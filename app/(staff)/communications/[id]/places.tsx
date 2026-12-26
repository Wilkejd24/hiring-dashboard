"use client";

import { useState } from "react";
import { Plus } from "@/components/icons/icons";
import { button, input } from "@/components/controls/styles";
import type { ItemView } from "@/data/access/communications";
import { listDays, longDay, monthDay, WEEKDAY_NAMES, weekdayOf } from "@/data/communications/days";
import { dueOf, nextAhead, placeChip } from "@/data/communications/due";
import { DETAIL_MAX, type ItemPlaceState, type PlaceRule } from "@/data/communications/model";
import { mayDiscard, useChanged, useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { ErrorBox } from "@/components/forms/form-messages";
import { addPlaceAction, changePlaceAction, removePlaceAction } from "../actions";
import { PlaceGlyph } from "@/components/communications/place-icon";
import { StateChip } from "../state-chip";
import { useSave } from "@/components/forms/use-save";

type ItemPlace = ItemView["itemPlaces"][number];

const UNSAVED = "Discard your changes to this place?";
const tall = `${input} min-h-11 text-base`;

function daysLine(place: PlaceRule, days: string[]): string {
  if (place.weekday === null) return `Ready by ${listDays(days)}`;
  if (days.length === 1) return longDay(days[0]);
  const weekdays = new Set(days.map(weekdayOf));
  return weekdays.size === 1 ? `${WEEKDAY_NAMES[[...weekdays][0]]}s, ${listDays(days)}` : listDays(days);
}

/** Where an item is going. People with manage access change it; everyone else reads the same list. */
export function Places({ view }: { view: ItemView }) {
  const { itemPlaces, places, canManage, item, today } = view;
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const { save, pending, error } = useSave();
  const free = places.filter((p) => p.inUse && !itemPlaces.some((x) => x.placeId === p.id));

  return (
    <div className="flex flex-col gap-2">
      {error ? <ErrorBox>{error.message}</ErrorBox> : null}
      <ul className="m-0 list-none divide-y divide-divider rounded-(--radius-lg) border border-border bg-surface p-0 shadow-card">
        {itemPlaces.length === 0 ? <li className="px-4 py-3 text-sm text-text-muted">Not going anywhere yet.{canManage ? " Add a place below." : ""}</li> : null}
        {itemPlaces.map((p) => {
          const place = places.find((x) => x.id === p.placeId)!;
          const days = p.days.map((d) => d.day);
          const chip = placeChip(p.state, dueOf(nextAhead(days, today), today), today, view.designs[p.id]);
          const hand = p.days.filter((d) => d.byHand).map((d) => d.day);
          return (
            <li key={p.id} className="flex flex-col gap-3 px-4 py-3" data-testid="item-place" data-place={place.name}>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <PlaceGlyph icon={place.icon} className="shrink-0 text-text-muted" />
                <div className="min-w-0 flex-1 basis-40">
                  <p className="font-semibold">{place.name}</p>
                  <p className="text-sm text-text-muted">
                    {[p.detail, daysLine(place, p.days.map((d) => d.day))].filter(Boolean).join(" · ")}
                  </p>
                  {canManage && hand.length > 0 && place.weekday !== null ? <p className="text-xs text-text-muted">Set by hand: {listDays(hand)}</p> : null}
                </div>
                <span className="text-sm text-text-muted">{p.owner}</span>
                <StateChip chip={chip} />
                {canManage ? (
                  <span className="flex gap-2">
                    <button
                      type="button"
                      disabled={pending}
                      className={button({ variant: "secondary", size: "sm" })}
                      onClick={() => save(() => changePlaceAction(p.id, { version: p.version, ownerId: p.ownerId, state: p.state === "ready" ? "to_do" : "ready", detail: p.detail, days: p.days.map((d) => d.day) }), "Saved")}
                    >
                      {p.state === "ready" ? "Not ready" : "Mark ready"}
                      <span className="sr-only">: {place.name}</span>
                    </button>
                    <button type="button" aria-expanded={open === p.id} className={button({ variant: "ghost", size: "sm" })} onClick={() => mayDiscard(UNSAVED) && setOpen(open === p.id ? null : p.id)}>
                      Change<span className="sr-only">: {place.name}</span>
                    </button>
                  </span>
                ) : null}
              </div>
              {canManage && open === p.id ? <PlaceEditor key={p.version} itemPlace={p} place={place} people={view.people} done={() => setOpen(null)} /> : null}
            </li>
          );
        })}
        {canManage && free.length > 0 ? (
          <li className="px-4 py-2">
            {adding ? (
              <AddPlace itemId={item.id} free={free} today={today} done={() => setAdding(false)} />
            ) : (
              <button type="button" className="inline-flex min-h-11 cursor-pointer items-center gap-2 border-0 bg-transparent p-0 text-sm font-semibold text-accent" onClick={() => setAdding(true)}>
                <Plus size={17} />
                Add a place
              </button>
            )}
          </li>
        ) : null}
      </ul>
    </div>
  );
}

function PlaceEditor({ itemPlace, place, people, done }: { itemPlace: ItemPlace; place: PlaceRule; people: { id: string; name: string }[]; done: () => void }) {
  const [ownerId, setOwner] = useState(itemPlace.ownerId);
  const [state, setState] = useState<ItemPlaceState>(itemPlace.state);
  const [detail, setDetail] = useState(itemPlace.detail);
  const [days, setDays] = useState(itemPlace.days.map((d) => d.day));
  const [next, setNext] = useState("");
  const { save, pending, error } = useSave();
  useUnsavedGuard(useChanged({ ownerId, state, detail, days, next }) && !pending, UNSAVED);
  // A day still in the box counts, so nothing typed is dropped on save.
  const all = [...new Set([...days, ...(next ? [next] : [])])].sort();
  // Someone who has since left still shows as who has it.
  const choices = people.some((x) => x.id === itemPlace.ownerId) ? people : [{ id: itemPlace.ownerId, name: itemPlace.owner }, ...people];

  return (
    <form
      className="flex flex-col gap-3 rounded-(--radius) bg-surface-subtle p-3"
      onSubmit={(e) => {
        e.preventDefault();
        save(() => changePlaceAction(itemPlace.id, { version: itemPlace.version, ownerId, state, detail, days: all }), "Saved", done);
      }}
    >
      <div className="grid gap-3 min-[560px]:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Who has it
          <select className={tall} value={ownerId} onChange={(e) => setOwner(e.target.value)}>
            {choices.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          State
          <select className={tall} value={state} onChange={(e) => setState(e.target.value as ItemPlaceState)}>
            <option value="to_do">To do</option>
            <option value="ready">Ready</option>
          </select>
        </label>
      </div>
      <label className="flex flex-col gap-1 text-sm font-semibold">
        Short line (optional)
        <input className={tall} value={detail} maxLength={DETAIL_MAX} placeholder={place.weekday === null ? "150 copies" : ""} onChange={(e) => setDetail(e.target.value)} />
      </label>
      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="mb-1 text-sm font-semibold">{place.weekday === null ? "Ready by" : "Days"}</legend>
        <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
          {days.map((d) => (
            <li key={d} className="inline-flex items-center gap-1 rounded-full border border-border bg-surface pl-3 text-sm">
              {monthDay(d)}
              <button type="button" aria-label={`Remove ${monthDay(d)}`} className="min-h-9 min-w-9 cursor-pointer border-0 bg-transparent text-base" onClick={() => setDays(days.filter((x) => x !== d))}>
                ×
              </button>
            </li>
          ))}
        </ul>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Add a day
          <input type="date" className={tall} value={next} onChange={(e) => setNext(e.target.value)} />
        </label>
      </fieldset>
      {error ? <ErrorBox>{error.fields.days ?? error.message}</ErrorBox> : null}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={pending} className={button()}>
          {pending ? "Saving…" : "Save"}
        </button>
        <button type="button" disabled={pending} className={button({ variant: "secondary" })} onClick={done}>
          Cancel
        </button>
        <button type="button" disabled={pending} className={`${button({ variant: "ghost" })} ml-auto`} onClick={() => save(() => removePlaceAction(itemPlace.id), "Removed")}>
          Remove this place
        </button>
      </div>
    </form>
  );
}

function AddPlace({ itemId, free, today, done }: { itemId: string; free: PlaceRule[]; today: string; done: () => void }) {
  const [placeId, setPlace] = useState(free[0].id);
  const [day, setDay] = useState("");
  const { save, pending, error } = useSave();
  useUnsavedGuard(useChanged({ placeId, day }) && !pending, "Discard this unsaved place?");
  return (
    <form
      className="flex flex-col gap-3 py-2"
      onSubmit={(e) => {
        e.preventDefault();
        save(() => addPlaceAction(itemId, { placeId, day }), "Added", done);
      }}
    >
      <div className="grid gap-3 min-[560px]:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Place
          <select className={tall} value={placeId} onChange={(e) => setPlace(e.target.value)}>
            {free.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          {free.find((p) => p.id === placeId)?.weekday === null ? "Ready by" : "First day"}
          <input type="date" className={tall} value={day} min={today} onChange={(e) => setDay(e.target.value)} />
        </label>
      </div>
      {error ? <ErrorBox>{error.fields.day ?? error.fields.placeId ?? error.message}</ErrorBox> : null}
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className={button()}>
          {pending ? "Adding…" : "Add"}
        </button>
        <button type="button" disabled={pending} className={button({ variant: "secondary" })} onClick={done}>
          Cancel
        </button>
      </div>
    </form>
  );
}
