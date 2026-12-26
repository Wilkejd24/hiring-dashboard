"use client";

import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import Link from "@/components/controls/link";
import { button, input, textarea } from "@/components/controls/styles";
import { missedNotes, planDates } from "@/data/communications/dates";
import { isDay, listDays, monthDay } from "@/data/communications/days";
import {
  AUDIENCE_MAX,
  LEVEL_NAMES,
  LEVELS,
  NOTES_MAX,
  TIME_MAX,
  TITLE_MAX,
  WEEKS_MAX,
  type EventChoice,
  type ItemInput,
  type Level,
  type PlaceRule,
  type Timing,
} from "@/data/communications/model";
import { ErrorBox } from "@/components/forms/form-messages";
import { useChanged, useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { deleteItemAction, updateItemAction } from "./actions";
import { useSave } from "@/components/forms/use-save";

export type EditingItem = {
  id: string;
  version: number;
  input: ItemInput;
  /** Places with days a person set, told before the days are filled again. */
  byHand: { place: string; days: string[] }[];
};

const noChange = () => () => {};

const field = "flex flex-col gap-1.5 text-sm font-semibold";
const tall = `${input} min-h-12 text-base`;
const choice = "flex min-h-12 cursor-pointer items-center gap-3 rounded-(--radius) border px-3 py-1";
const on = "border-accent bg-accent-soft";
const off = "border-border bg-surface";

function Problem({ text }: { text?: string }) {
  return text ? (
    <span role="alert" className="text-[13px] text-danger-text">
      {text}
    </span>
  ) : null;
}

/** Changing something on the plan, phone first. New things start from the request form. */
export function ItemForm({ today, places, people, start, events, editing }: { today: string; events: EventChoice[]; places: PlaceRule[]; people: { id: string; name: string }[]; start: ItemInput; editing: EditingItem }) {
  const router = useRouter();
  const [value, setValue] = useState(start);
  const [moveDays, setMoveDays] = useState(true);
  const [confirming, setConfirming] = useState(false);
  const { save, pending, error } = useSave();
  const set = <K extends keyof ItemInput>(key: K, v: ItemInput[K]) => setValue((was) => ({ ...was, [key]: v }));
  const fields = error?.fields ?? {};
  useUnsavedGuard(useChanged(value) && !pending, "Discard your changes to this item?");
  // Until the page is live a press would send the form the browser's own way and lose it.
  const live = useSyncExternalStore(noChange, () => true, () => false);

  // Added straight to the plan: its days are chosen place by place, so nothing here moves them.
  const direct = editing.input.level === null;
  const day = value.when === "event" ? value.eventDate : value.startDate;
  const weeks = Number(value.weeks);
  const level = LEVELS.find((l) => l === value.level);
  const timing: Timing | null = !isDay(day) ? null : value.when === "event" ? { kind: "event", date: day } : Number.isInteger(weeks) && weeks >= 1 && weeks <= WEEKS_MAX ? { kind: "ongoing", start: day, weeks } : null;
  const redated = !direct && (["when", "eventDate", "startDate", "weeks", "level"] as const).some((k) => value[k] !== editing.input[k]);
  // What no longer fits, told before saving.
  const missed = timing && level && redated && moveDays ? missedNotes(places, planDates(places, timing, level as Level, today)) : [];

  function submit(e: React.FormEvent) {
    e.preventDefault();
    save(() => updateItemAction(editing.id, value, { version: editing.version, moveDays: redated && moveDays }), null, () => router.push(`/communications/${editing.id}`));
  }

  return (
    <form onSubmit={submit} noValidate className="mx-auto flex w-full max-w-[560px] flex-col gap-4">
      <div className="flex items-baseline justify-between gap-3">
        <h1>Edit</h1>
        <Link data-cancel href={`/communications/${editing.id}`} className="inline-flex min-h-11 items-center text-base font-semibold text-accent">
          Cancel
        </Link>
      </div>

      <label className={field}>
        What is it?
        <input className={tall} value={value.title} maxLength={TITLE_MAX} onChange={(e) => set("title", e.target.value)} aria-invalid={fields.title ? true : undefined} />
        <Problem text={fields.title} />
      </label>

      {direct ? null : (
        <>
      <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
        <legend className="mb-1.5 text-sm font-semibold">When is it?</legend>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ["event", "On a date"],
              ["ongoing", "Ongoing"],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className={`${choice} text-base font-semibold ${value.when === key ? on : off}`}>
              <input type="radio" name="when" className="size-4 accent-accent" checked={value.when === key} onChange={() => set("when", key)} />
              {label}
            </label>
          ))}
        </div>
      </fieldset>

      {value.when === "event" ? (
        <div className="grid grid-cols-[3fr_2fr] gap-2">
          <label className={field}>
            Date
            <input type="date" className={tall} value={value.eventDate} onChange={(e) => set("eventDate", e.target.value)} aria-invalid={fields.eventDate ? true : undefined} />
            <Problem text={fields.eventDate} />
          </label>
          <label className={field}>
            Time (optional)
            <input className={tall} value={value.eventTime} maxLength={TIME_MAX} placeholder="6:30 pm" onChange={(e) => set("eventTime", e.target.value)} />
            <Problem text={fields.eventTime} />
          </label>
        </div>
      ) : (
        <div className="grid grid-cols-[3fr_2fr] gap-2">
          <label className={field}>
            Start
            <input type="date" className={tall} value={value.startDate} onChange={(e) => set("startDate", e.target.value)} aria-invalid={fields.startDate ? true : undefined} />
            <Problem text={fields.startDate} />
          </label>
          <label className={field}>
            How many weeks
            <input className={tall} inputMode="numeric" value={value.weeks} onChange={(e) => set("weeks", e.target.value)} aria-invalid={fields.weeks ? true : undefined} />
            <Problem text={fields.weeks} />
          </label>
        </div>
      )}

      <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
        <legend className="mb-1.5 text-sm font-semibold">Level</legend>
        {LEVELS.map((l) => (
          <label key={l} className={`${choice} ${value.level === l ? on : off}`}>
            <input type="radio" name="level" className="size-4 shrink-0 accent-accent" checked={value.level === l} onChange={() => set("level", l)} />
            <span className="flex min-w-0 flex-col">
              <span className="text-sm font-semibold">
                {l} · {LEVEL_NAMES[l].name}
              </span>
              <span className="text-[13px] text-text-muted">{LEVEL_NAMES[l].line}</span>
            </span>
          </label>
        ))}
        <Problem text={fields.level} />
      </fieldset>
        </>
      )}

      <label className={field}>
        Who has it
        <select className={tall} value={value.ownerId} onChange={(e) => set("ownerId", e.target.value)}>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <Problem text={fields.ownerId} />
      </label>

      <label className={field}>
        Who is it for? (optional)
        <input className={tall} value={value.audience} maxLength={AUDIENCE_MAX} onChange={(e) => set("audience", e.target.value)} />
        <Problem text={fields.audience} />
      </label>

      {direct && (events.length > 0 || value.eventId) ? (
        <label className={field}>
          Is it for an event? (optional)
          <select className={tall} value={value.eventId} onChange={(e) => set("eventId", e.target.value)}>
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

        <label className={field}>
          {direct ? "What should it say? (only people with communications access see this)" : "Notes (only people with communications access see these)"}
          <textarea className={textarea} rows={4} value={value.notes} maxLength={NOTES_MAX} onChange={(e) => set("notes", e.target.value)} />
          <Problem text={fields.notes} />
        </label>

      {redated ? (
        <fieldset className="m-0 flex flex-col gap-2 rounded-(--radius-lg) border border-border bg-surface p-4">
          <legend className="sr-only">The days it goes out</legend>
          <p className="text-sm font-semibold">You changed when or the level. What about the days it goes out?</p>
          {(
            [
              [true, "Use the new days"],
              [false, "Keep the days as they are"],
            ] as const
          ).map(([key, label]) => (
            <label key={label} className="flex min-h-11 items-center gap-3 text-sm font-semibold">
              <input type="radio" name="move" className="size-4 accent-accent" checked={moveDays === key} onChange={() => setMoveDays(key)} />
              {label}
            </label>
          ))}
          {moveDays && editing.byHand.length > 0 ? (
            <p className="text-[13px] text-text-muted">
              Days set by hand stay: {editing.byHand.map((b) => `${b.place} (${listDays(b.days)})`).join("; ")}.
            </p>
          ) : null}
        </fieldset>
      ) : null}

      {missed.length > 0 ? (
        <div role="status" className="rounded-(--radius-lg) border border-warning-text/20 bg-warning-bg px-4 py-3 text-sm text-warning-text">
          <p className="font-semibold">Not everything fits any more</p>
          <ul className="m-0 mt-1 list-disc pl-5">
            {missed.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {error ? <ErrorBox>{error.message}</ErrorBox> : null}
      <button type="submit" className={`${button()} min-h-12 w-full text-base`} disabled={pending || !live}>
        {pending ? "Saving…" : "Save changes"}
      </button>

      {confirming ? (
          <div role="group" aria-labelledby="delete-question" className="flex flex-col gap-2 rounded-(--radius-lg) border border-border bg-surface p-4">
            <p id="delete-question" className="text-base font-semibold">
              Delete this from the plan, with all its days?
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className={`${button({ variant: "danger" })} min-h-12`} disabled={pending} onClick={() => save(() => deleteItemAction(editing.id, editing.version), null, () => router.push("/communications"))}>
                Delete
              </button>
              <button type="button" className={`${button({ variant: "secondary" })} min-h-12`} disabled={pending} onClick={() => setConfirming(false)}>
                Keep
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className={`${button({ variant: "ghost" })} self-start`} onClick={() => setConfirming(true)}>
            Delete
          </button>
        )}
    </form>
  );
}
