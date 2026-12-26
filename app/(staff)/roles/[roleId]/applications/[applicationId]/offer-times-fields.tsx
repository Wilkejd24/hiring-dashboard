"use client";

import { useState } from "react";
import { formatChurchClock, formatChurchWhen, wallToUtc, type SlotDay } from "@/data/hiring/slots";
import { OFFER_SLOTS_MAX, OFFER_SLOTS_MIN, OFFER_WINDOW_CHOICES } from "@/data/hiring/offer-model";
import { FieldError } from "@/components/forms/form-messages";
import { inputClass, secondaryButton, textButton } from "@/components/controls/styles";

const SHOWN_PER_DAY = 3;

export type OfferTimesProps = {
  connected: boolean;
  reconnectNeeded: boolean;
  /** Suggested starts (connected, free/busy read); empty otherwise. */
  days: SlotDay[];
  busyFailed: boolean;
  offerMode: "open" | "slots";
  onOfferMode: (mode: "open" | "slots") => void;
  windowDays: number;
  onWindowDays: (days: number) => void;
  slots: string[];
  onSlots: (slots: string[]) => void;
  firstName: string;
  errors: { offerMode?: string; windowDays?: string; slots?: string };
};

/**
 * Epic 14, story 14.5 (E14-REQ-40): the time part of the Schedule interview dialog in pick mode. "Any of
 * my open times" (the default, needs the connected calendar): the candidate sees every free time over 7, 14
 * or 21 days. "Only these times": 2 to 6 hand-picked starts, from the suggestions or typed by hand.
 */
export function OfferTimesFields(p: OfferTimesProps) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const typed = (() => {
    if (!date || !/^\d{2}:\d{2}$/.test(time)) return null;
    const [h, m] = time.split(":").map(Number);
    return wallToUtc(date, h * 60 + m);
  })();
  const toggle = (iso: string) => p.onSlots(p.slots.includes(iso) ? p.slots.filter((s) => s !== iso) : [...p.slots, iso].sort());
  const canAdd = typed !== null && !p.slots.includes(typed.toISOString()) && p.slots.length < OFFER_SLOTS_MAX;

  return (
    <fieldset>
      <legend className="mb-1 block text-sm font-semibold">Times (Central Time)</legend>
      <div className="flex flex-col gap-2" role="radiogroup" aria-label="How to offer times">
        <label className={`flex items-start gap-2 text-sm max-[759px]:min-h-11 ${p.connected ? "" : "text-text-muted"}`}>
          <input type="radio" name="offer-mode" className="mt-1" checked={p.offerMode === "open"} disabled={!p.connected} onChange={() => p.onOfferMode("open")} data-testid="offer-mode-open" />
          <span>
            <span className="font-semibold">Any of my open times</span>
            <span className="block text-text-muted">
              {p.connected
                ? `${p.firstName} sees every free time on your calendar, inside your working hours.`
                : p.reconnectNeeded
                  ? "Not available: the calendar needs reconnecting in Settings."
                  : "Not available: connect Google Calendar in Settings first."}
            </span>
          </span>
        </label>
        <label className="flex items-start gap-2 text-sm max-[759px]:min-h-11">
          <input type="radio" name="offer-mode" className="mt-1" checked={p.offerMode === "slots"} onChange={() => p.onOfferMode("slots")} data-testid="offer-mode-slots" />
          <span>
            <span className="font-semibold">Only these times</span>
            <span className="block text-text-muted">
              Pick {OFFER_SLOTS_MIN} to {OFFER_SLOTS_MAX} times yourself.
            </span>
          </span>
        </label>
      </div>
      <FieldError id="offer-mode-error" message={p.errors.offerMode} />

      {p.offerMode === "open" ? (
        <div className="mt-3">
          <label htmlFor="offer-window" className="mb-1 block text-xs font-semibold text-text-muted">
            Show times for
          </label>
          <select id="offer-window" className={`${inputClass} min-h-11 sm:w-48`} value={p.windowDays} onChange={(e) => p.onWindowDays(Number(e.target.value))} data-testid="offer-window">
            {OFFER_WINDOW_CHOICES.map((d) => (
              <option key={d} value={d}>
                The next {d} days
              </option>
            ))}
          </select>
          <FieldError id="offer-window-error" message={p.errors.windowDays} />
        </div>
      ) : (
        <div className="mt-3 flex flex-col gap-3">
          {p.connected && p.busyFailed ? (
            <p className="text-sm text-danger-text" role="status">
              Couldn&apos;t read your calendar. You can still add times by hand.
            </p>
          ) : null}
          {p.days.length > 0 ? (
            <div className="flex flex-col gap-3" data-testid="offer-suggested">
              {p.days.map((day) => {
                const all = expanded.has(day.date);
                const shown = all ? day.starts : day.starts.slice(0, SHOWN_PER_DAY);
                return (
                  <div key={day.date}>
                    <p className="m-0 mb-1 text-sm font-semibold">{day.label}</p>
                    <div className="flex flex-wrap gap-2">
                      {shown.map((s) => {
                        const iso = s.toISOString();
                        return (
                          <button
                            key={iso}
                            type="button"
                            data-testid="offer-slot"
                            aria-pressed={p.slots.includes(iso)}
                            disabled={!p.slots.includes(iso) && p.slots.length >= OFFER_SLOTS_MAX}
                            onClick={() => toggle(iso)}
                            className="min-h-11 rounded-(--radius) border border-border bg-surface px-3 text-sm hover:border-border-strong disabled:opacity-50 aria-[pressed=true]:border-brand aria-[pressed=true]:bg-accent-soft min-[760px]:min-h-9"
                          >
                            {formatChurchClock(s)}
                          </button>
                        );
                      })}
                      {day.starts.length > SHOWN_PER_DAY && !all ? (
                        <button type="button" className={textButton} onClick={() => setExpanded((e) => new Set(e).add(day.date))}>
                          Show more
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : null}
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label htmlFor="offer-date" className="mb-1 block text-xs font-semibold text-text-muted">
                Add a time: date
              </label>
              <input id="offer-date" type="date" className={`${inputClass} min-h-11`} value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            <div>
              <label htmlFor="offer-time" className="mb-1 block text-xs font-semibold text-text-muted">
                Start time
              </label>
              <input id="offer-time" type="time" step={900} className={`${inputClass} min-h-11`} value={time} onChange={(e) => setTime(e.target.value)} />
            </div>
            <button
              type="button"
              className={secondaryButton}
              disabled={!canAdd}
              data-testid="offer-add-time"
              onClick={() => {
                if (typed) toggle(typed.toISOString());
              }}
            >
              Add time
            </button>
          </div>
          <div aria-live="polite" data-testid="offer-chosen">
            <p className="m-0 text-sm text-text-muted">
              {p.slots.length} chosen. Choose {OFFER_SLOTS_MIN} to {OFFER_SLOTS_MAX}.
            </p>
            {p.slots.length > 0 ? (
              <ul className="m-0 mt-1 flex list-none flex-col gap-1 p-0">
                {p.slots.map((iso) => (
                  <li key={iso} className="flex items-center justify-between gap-2 text-sm">
                    <span>{formatChurchWhen(new Date(iso))}</span>
                    <button type="button" className={textButton} onClick={() => toggle(iso)} aria-label={`Remove ${formatChurchWhen(new Date(iso))}`}>
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          <FieldError id="offer-slots-error" message={p.errors.slots} />
        </div>
      )}
    </fieldset>
  );
}
