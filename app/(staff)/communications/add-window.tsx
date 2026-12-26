"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { Plus, X } from "@/components/icons/icons";
import Link from "@/components/controls/link";
import { button, input, textarea } from "@/components/controls/styles";
import { dayNote, nextFree, partsOf, type Part } from "@/data/communications/adding";
import { addDays, monthDay } from "@/data/communications/days";
import { AUDIENCE_MAX, NOTES_MAX, TITLE_MAX, type EventChoice, type PlaceRule } from "@/data/communications/model";
import { announceSaved, Dialog, ErrorBox, useChanged, useUnsavedGuard } from "../roles/ui";
import { addToPlanAction } from "./actions";
import { PlaceGlyph } from "./place-icon";
import { useSave } from "./use-save";

/** Where it was opened from: a channel, and the first day it may start on. */
type Start = { channel?: string; from?: string };
type Given = {
  today: string;
  /** Places in use. */
  places: PlaceRule[];
  /** Days each place already has, as `placeId:monday`. */
  counts: Record<string, number>;
  events: EventChoice[];
};

const Opener = createContext<(start: Start) => void>(() => {});

/** Story 22.11: one window for adding straight to the plan, opened by any AddButton inside. */
export function AddWindow({ children, ...given }: Given & { children: React.ReactNode }) {
  const [start, setStart] = useState<Start | null>(null);
  const open = useCallback((s: Start) => setStart(s), []);
  const close = () => setStart(null);
  return (
    <Opener.Provider value={open}>
      {children}
      <Dialog open={start !== null} onClose={close} title="Add to the plan" testId="add-window">
        {start ? <AddForm {...given} start={start} close={close} /> : null}
      </Dialog>
    </Opener.Provider>
  );
}

export function AddButton({ from }: { from?: string }) {
  const open = useContext(Opener);
  return (
    <button type="button" className={`${button()} min-h-11 px-5 text-base max-[759px]:flex-1`} onClick={() => open({ from })} data-opens>
      <Plus size={18} />
      Add
    </button>
  );
}

/** An empty spot on the calendar. */
export function AddSpot({ channel, from, week }: { channel: string; from: string; week: string }) {
  const open = useContext(Opener);
  return (
    <button
      type="button"
      className="flex min-h-9 w-full cursor-pointer items-center gap-1 rounded-md border border-dashed border-border-strong bg-transparent px-2 py-1.5 text-xs font-semibold text-accent hover:bg-accent-soft"
      onClick={() => open({ channel, from })}
      data-opens
    >
      <Plus size={14} />
      Add<span className="sr-only">: {channel}, {week}</span>
    </button>
  );
}

const field = "flex flex-col gap-1.5 text-sm font-semibold";
const tall = `${input} min-h-11 text-base font-normal`;
const words = "inline-flex min-h-11 cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 text-sm font-semibold text-accent";

function Problem({ text }: { text?: string }) {
  return text ? (
    <span role="alert" className="text-[13px] font-semibold text-danger-text">
      {text}
    </span>
  ) : null;
}

type Pick = { channel: string; part: number; days: string[] };

function AddForm({ today, places, counts, events, start, close }: Given & { start: Start; close: () => void }) {
  const from = start.from && start.from > today ? start.from : today;
  const channels = useMemo(
    () =>
      [...new Set(places.map((p) => p.columnName))].map((name) => {
        const inside = places.filter((p) => p.columnName === name);
        return { name, icon: inside[0]!.icon, parts: partsOf(inside, name) };
      }),
    [places],
  );
  const partsIn = (channel: string): Part[] => channels.find((c) => c.name === channel)!.parts;
  const fresh = (channel: string): Pick => ({ channel, part: 0, days: [nextFree(partsIn(channel)[0]!.places, counts, from)] });

  const [title, setTitle] = useState("");
  const [picks, setPicks] = useState<Pick[]>(start.channel ? [fresh(start.channel)] : []);
  const [more, setMore] = useState(false);
  const [notes, setNotes] = useState("");
  const [audience, setAudience] = useState("");
  const [eventId, setEvent] = useState("");
  const { save, pending, error, fixed } = useSave();
  const fields = error?.fields ?? {};
  const mayClose = useUnsavedGuard(useChanged({ title, picks, notes, audience, eventId }) && !pending, "Discard this unsaved item?");

  const change = (channel: string, next: Partial<Pick>) => {
    fixed(...partsIn(channel).flatMap((p) => p.places.map((x) => x.id)));
    setPicks((was) => was.map((p) => (p.channel === channel ? { ...p, ...next } : p)));
  };
  const toggle = (channel: string) => {
    fixed("places");
    setPicks((was) => (was.some((p) => p.channel === channel) ? was.filter((p) => p.channel !== channel) : [...was, fresh(channel)]));
  };

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const chosen = picks.flatMap((p) => partsIn(p.channel)[p.part]!.places.map((x) => ({ placeId: x.id, days: p.days })));
    save(
      () => addToPlanAction({ title, places: chosen, notes, audience, eventId }),
      null,
      ({ id }) => {
        announceSaved("Added to the plan", { href: `/communications/${id}`, label: "See it" });
        close();
      },
    );
  }

  return (
    <form onSubmit={submit} noValidate className="mt-4 flex flex-col gap-4">
      <label className={field}>
        What is it?
        <input
          className={tall}
          value={title}
          maxLength={TITLE_MAX}
          aria-invalid={fields.title ? true : undefined}
          onChange={(e) => {
            fixed("title");
            setTitle(e.target.value);
          }}
        />
        <Problem text={fields.title} />
      </label>

      <fieldset className="m-0 border-0 p-0">
        <legend className="mb-1.5 text-sm font-semibold">
          Where does it go? <span className="font-normal text-text-muted">Pick all that fit</span>
        </legend>
        <div className="grid grid-cols-2 gap-2 min-[760px]:grid-cols-[repeat(4,auto)]">
          {channels.map((c) => {
            const on = picks.some((p) => p.channel === c.name);
            return (
              <label
                key={c.name}
                className={`relative flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-(--radius) border px-1.5 py-1 text-sm font-semibold has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent ${on ? "border-accent bg-accent-soft text-accent-soft-text ring-1 ring-accent" : "border-border-strong bg-surface"}`}
              >
                <input type="checkbox" className="absolute inset-0 m-0 size-full cursor-pointer opacity-0" checked={on} onChange={() => toggle(c.name)} />
                <PlaceGlyph icon={c.icon} className="shrink-0" />
                {c.name}
              </label>
            );
          })}
        </div>
        <Problem text={fields.places} />
      </fieldset>

      {picks.length > 0 ? (
        <ul className="m-0 list-none divide-y divide-divider rounded-(--radius-lg) border border-border p-0">
          {channels.flatMap((c) => {
            const pick = picks.find((p) => p.channel === c.name);
            if (!pick) return [];
            const chosen = c.parts[pick.part]!.places;
            return [
              <li key={c.name} className="flex flex-col gap-1.5 px-3 pt-3 pb-1" data-testid="add-channel" data-channel={c.name}>
                <div className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2 text-sm font-semibold">
                    <PlaceGlyph icon={c.icon} className="shrink-0 text-accent" />
                    {c.name}
                  </span>
                  {c.parts.length > 1 ? (
                    <select
                      aria-label={`Which part of ${c.name}`}
                      className={`${input} min-h-11 min-w-0 text-base`}
                      value={pick.part}
                      onChange={(e) => {
                        const part = Number(e.target.value);
                        // A day the person has not touched moves to the next one this part has room on.
                        const untouched = pick.days.length === 1 && pick.days[0] === nextFree(chosen, counts, from);
                        change(c.name, { part, ...(untouched ? { days: [nextFree(c.parts[part]!.places, counts, from)] } : {}) });
                      }}
                    >
                      {c.parts.map((p, i) => (
                        <option key={p.label} value={i}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  ) : null}
                </div>
                {pick.days.map((day, i) => {
                  const note = day ? dayNote(chosen, counts, i === 0 ? from : pick.days[i - 1]! || from, day) : null;
                  return (
                    <div key={i} className="flex flex-col gap-1">
                      <div className="flex items-center gap-2">
                        <input
                          type="date"
                          aria-label={i === 0 ? `${c.name} day` : `${c.name} day ${i + 1}`}
                          className={`${tall} min-w-0 flex-1`}
                          value={day}
                          min={today}
                          onChange={(e) => change(c.name, { days: pick.days.map((d, n) => (n === i ? e.target.value : d)) })}
                        />
                        {pick.days.length > 1 ? (
                          <button type="button" aria-label={`Remove ${c.name} day ${i + 1}`} className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center border-0 bg-transparent p-0 text-text-muted" onClick={() => change(c.name, { days: pick.days.filter((_, n) => n !== i) })}>
                            <X size={18} />
                          </button>
                        ) : null}
                      </div>
                      <div className="flex min-h-8 items-center gap-3">
                        {note ? <span className={`text-[13px] ${note.full ? "font-semibold text-warning-text" : "text-text-muted"}`}>{note.words}</span> : null}
                        {i === pick.days.length - 1 ? (
                          <button type="button" className={`${words} ml-auto shrink-0`} onClick={() => change(c.name, { days: [...pick.days, nextFree(chosen, counts, addDays([...pick.days].sort().at(-1) || from, 1))] })}>
                            <Plus size={16} />
                            Another day<span className="sr-only">: {c.name}</span>
                          </button>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
                <Problem text={chosen.map((p) => fields[p.id]).find(Boolean)} />
              </li>,
            ];
          })}
        </ul>
      ) : null}

      {more ? (
        <div className="flex flex-col gap-4">
          <label className={field}>
            What should it say? (optional)
            <textarea className={`${textarea} font-normal`} rows={3} value={notes} maxLength={NOTES_MAX} onChange={(e) => setNotes(e.target.value)} />
            <Problem text={fields.notes} />
          </label>
          <label className={field}>
            Who is it for? (optional)
            <input className={tall} value={audience} maxLength={AUDIENCE_MAX} onChange={(e) => setAudience(e.target.value)} />
            <Problem text={fields.audience} />
          </label>
          {events.length > 0 ? (
            <label className={field}>
              Is it for an event? (optional)
              <select
                className={tall}
                value={eventId}
                onChange={(e) => {
                  fixed("eventId");
                  setEvent(e.target.value);
                }}
              >
                <option value="">No</option>
                {events.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}, {monthDay(e.day)}
                  </option>
                ))}
              </select>
              <Problem text={fields.eventId} />
            </label>
          ) : null}
        </div>
      ) : (
        <button type="button" className={`${words} self-start`} onClick={() => setMore(true)}>
          <Plus size={16} />
          Add details, if you want
        </button>
      )}

      {error ? <ErrorBox>{error.message}</ErrorBox> : null}
      <div className="flex gap-2">
        <button type="submit" className={`${button()} min-h-11 px-6 max-[759px]:flex-1`} disabled={pending}>
          {pending ? "Adding…" : "Add"}
        </button>
        <button type="button" className={`${button({ variant: "secondary" })} min-h-11`} disabled={pending} onClick={close}>
          Cancel
        </button>
      </div>
      <p className="m-0 text-sm text-text-muted">
        Did someone ask for this?{" "}
        <Link href="/communications/requests/new" className="font-semibold text-accent">
          Use the request form
        </Link>
      </p>
      {/* Last, so opening the window lands on the first question. */}
      <button type="button" aria-label="Close" className="absolute top-4 right-4 inline-flex size-11 cursor-pointer items-center justify-center border-0 bg-transparent p-0 text-text-muted" onClick={() => mayClose() && close()}>
        <X size={20} />
      </button>
    </form>
  );
}
