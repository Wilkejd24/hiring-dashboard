"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp } from "@/components/icons/icons";
import { button, iconButton, input } from "@/components/controls/styles";
import { WEEKDAY_NAMES } from "@/data/communications/days";
import { LEVEL_NAMES, LEVELS, PLACE_NAME_MAX, type PlaceRule } from "@/data/communications/model";
import { PlaceGlyph } from "@/components/communications/place-icon";
import { useSave } from "../../communications/use-save";
import { mayDiscard, useChanged, useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { ErrorBox } from "@/components/forms/form-messages";
import { movePlaceAction, savePlaceAction } from "./actions";

const UNSAVED = "Discard your changes to this place?";
const tall = `${input} min-h-11 text-base`;
const field = "flex flex-col gap-1 text-sm font-semibold";

function summary(p: PlaceRule): string {
  const day = p.weekday === null ? "No day of its own" : WEEKDAY_NAMES[p.weekday];
  const spots = p.spots === null ? "no limit" : `${p.spots} a week`;
  const weeks = LEVELS.filter((l) => p.weeks[l]).map((l, i) => `${p.weeks[l]}${i === 0 ? (p.weeks[l] === 1 ? " week" : " weeks") : ""} at level ${l}`);
  return [day, spots, p.weekday === null ? "added by hand" : weeks.length ? weeks.join(", ") : "no level uses it", p.inUse ? "" : "not in use"].filter(Boolean).join(" · ");
}

/** The places in their order: name, day, spots, whether it is used, and weeks per level. */
export function PlaceList({ places }: { places: PlaceRule[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const { save, pending, error } = useSave();
  return (
    <div className="flex flex-col gap-2">
      {error ? <ErrorBox>{error.message}</ErrorBox> : null}
      <ul className="m-0 list-none divide-y divide-divider rounded-(--radius-lg) border border-border bg-surface p-0 shadow-card">
        {places.map((p, i) => (
          <li key={p.id} className="flex flex-col gap-3 px-4 py-3" data-testid="settings-place" data-place={p.name}>
            <div className="flex items-center gap-3">
              <PlaceGlyph icon={p.icon} className="shrink-0 text-text-muted" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{p.name}</p>
                <p className="text-sm text-text-muted">{summary(p)}</p>
              </div>
              <button type="button" className={iconButton({ variant: "ghost" })} aria-label={`Move ${p.name} up`} disabled={pending || i === 0} onClick={() => save(() => movePlaceAction(p.id, "up"), "Moved")}>
                <ChevronUp size={18} />
              </button>
              <button type="button" className={iconButton({ variant: "ghost" })} aria-label={`Move ${p.name} down`} disabled={pending || i === places.length - 1} onClick={() => save(() => movePlaceAction(p.id, "down"), "Moved")}>
                <ChevronDown size={18} />
              </button>
              <button type="button" className={button({ variant: "secondary", size: "sm" })} aria-expanded={open === p.id} onClick={() => mayDiscard(UNSAVED) && setOpen(open === p.id ? null : p.id)}>
                Change<span className="sr-only">: {p.name}</span>
              </button>
            </div>
            {open === p.id ? <PlaceForm place={p} done={() => setOpen(null)} /> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

function PlaceForm({ place, done }: { place: PlaceRule; done: () => void }) {
  const [name, setName] = useState(place.name);
  const [weekday, setWeekday] = useState(place.weekday === null ? "" : String(place.weekday));
  const [spots, setSpots] = useState(place.spots === null ? "" : String(place.spots));
  const [inUse, setInUse] = useState(place.inUse);
  const [weeks, setWeeks] = useState(LEVELS.map((l) => (place.weeks[l] ? String(place.weeks[l]) : "")));
  const { save, pending, error } = useSave();
  const fields = error?.fields ?? {};
  useUnsavedGuard(useChanged({ name, weekday, spots, inUse, weeks }) && !pending, UNSAVED);
  return (
    <form
      className="flex flex-col gap-3 rounded-(--radius) bg-surface-subtle p-3"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        save(() => savePlaceAction(place.id, { name, weekday: weekday === "" ? null : Number(weekday), spots, inUse, weeks }), "Saved", done);
      }}
    >
      <div className="grid gap-3 min-[560px]:grid-cols-[2fr_1fr_1fr]">
        <label className={field}>
          Name
          <input className={tall} value={name} maxLength={PLACE_NAME_MAX} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className={field}>
          Day
          <select className={tall} value={weekday} onChange={(e) => setWeekday(e.target.value)}>
            <option value="">None</option>
            {WEEKDAY_NAMES.map((d, i) => (
              <option key={d} value={i}>
                {d}
              </option>
            ))}
          </select>
        </label>
        <label className={field}>
          Spots a week
          <input className={tall} inputMode="numeric" value={spots} placeholder="No limit" onChange={(e) => setSpots(e.target.value)} />
        </label>
      </div>
      {weekday === "" ? (
        <p className="text-sm text-text-muted">With no day of its own, this place is added to an item by hand with a ready-by day.</p>
      ) : (
        <fieldset className="m-0 border-0 p-0">
          <legend className="mb-1 text-sm font-semibold">Weeks for each level (blank: not suggested)</legend>
          <div className="grid grid-cols-5 gap-2">
            {LEVELS.map((l, i) => (
              <label key={l} className={field}>
                <span title={LEVEL_NAMES[l].name}>
                  L{l}
                  <span className="sr-only">: {LEVEL_NAMES[l].name}</span>
                </span>
                <input className={tall} inputMode="numeric" value={weeks[i]} onChange={(e) => setWeeks(weeks.map((w, j) => (j === i ? e.target.value : w)))} />
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
        <input type="checkbox" className="size-5 accent-accent" checked={inUse} onChange={(e) => setInUse(e.target.checked)} />
        In use
      </label>
      {error ? <ErrorBox>{Object.values(fields)[0] ?? error.message}</ErrorBox> : null}
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className={button()}>
          {pending ? "Saving…" : "Save"}
        </button>
        <button type="button" disabled={pending} className={button({ variant: "secondary" })} onClick={done}>
          Cancel
        </button>
      </div>
    </form>
  );
}
