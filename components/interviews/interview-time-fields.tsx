"use client";

// When the interview starts: suggested times, or a typed date and time.

import type { ScheduleData } from "@/data/access/interviews";
import { formatChurchClock } from "@/data/hiring/slots";
import { FieldError } from "@/components/forms/form-messages";
import { inputClass, textButton } from "@/components/controls/styles";
import { field } from "./schedule-field-label";
import type { EditInterview } from "./schedule-interview-dialog";
import type { InterviewAvailability } from "./use-interview-availability";
import type { ScheduleFields } from "./use-schedule-fields";

const SHOWN_PER_DAY = 3;

export function InterviewTimeFields({ edit, data, form, availability }: { edit?: EditInterview; data: ScheduleData; form: ScheduleFields; availability: InterviewAvailability }) {
  const { pickMode, custom, setCustom, expanded, setExpanded, slot, setSlot, setForce, setFailure, date, setDate, time, setTime, fields } = form;
  const { connected, busy, days, start, busyNames, ownerBusyThen, busyThen } = availability;
  return (
    <fieldset hidden={pickMode}>
      <legend className={field}>Time (Central Time)</legend>
      {connected && busy === null ? (
        <p className="mb-2 text-sm text-danger-text" role="status" data-testid="free-busy-failed">
          Couldn&apos;t read your calendar. You can still pick another time.
        </p>
      ) : null}
      {connected && busy && !custom ? (
        days.length === 0 ? (
          <p className="mb-2 text-sm text-text-muted" data-testid="no-suggestions">
            No open times in the next {data.settings.lookaheadDays} days. Pick another time.
          </p>
        ) : (
          <div className="flex flex-col gap-3" data-testid="suggested-times">
            {days.map((day) => {
              const all = expanded.has(day.date);
              const shown = all ? day.starts : day.starts.slice(0, SHOWN_PER_DAY);
              return (
                <div key={day.date} data-testid="slot-day">
                  <p className="m-0 mb-1 text-sm font-semibold">{day.label}</p>
                  <div className="flex flex-wrap gap-2">
                    {shown.map((s) => (
                      <button
                        key={s.toISOString()}
                        type="button"
                        data-testid="slot"
                        aria-pressed={slot === s.toISOString()}
                        onClick={() => {
                          setSlot(s.toISOString());
                          setForce(false);
                          setFailure(null);
                        }}
                        className="min-h-11 rounded-(--radius) border border-border bg-surface px-3 text-sm hover:border-border-strong aria-[pressed=true]:border-brand aria-[pressed=true]:bg-accent-soft min-[760px]:min-h-9"
                      >
                        {formatChurchClock(s)}
                      </button>
                    ))}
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
        )
      ) : null}
      {connected && !custom ? (
        <button type="button" className={`${textButton} mt-2`} data-testid="pick-another-time" onClick={() => setCustom(true)}>
          Pick another time
        </button>
      ) : null}
      {custom ? (
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="interview-date" className="mb-1 block text-xs font-semibold text-text-muted">
              Date
            </label>
            <input id="interview-date" type="date" className={`${inputClass} min-h-11`} value={date} onChange={(e) => { setDate(e.target.value); setForce(false); }} />
          </div>
          <div>
            <label htmlFor="interview-time" className="mb-1 block text-xs font-semibold text-text-muted">
              Start time
            </label>
            <input id="interview-time" type="time" step={edit ? 60 : 900} className={`${inputClass} min-h-11`} value={time} onChange={(e) => { setTime(e.target.value); setForce(false); }} />
          </div>
          {connected && busy ? (
            <button type="button" className={textButton} onClick={() => { setCustom(false); setForce(false); }}>
              Back to suggestions
            </button>
          ) : null}
        </div>
      ) : null}
      <FieldError id="interview-time-error" message={fields.startsAt} />
      {start && !fields.startsAt ? (
        <p className="mt-2 text-sm text-text-muted" data-testid="chosen-time">
          {new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" }).format(start)} Central Time
        </p>
      ) : null}
      {busyThen ? (
        <p className="mt-1 text-sm font-semibold text-warning-text" role="status" data-testid="busy-warning">
          {ownerBusyThen ? "You're busy then." : `${busyNames.join(" and ")} is busy then.`}
        </p>
      ) : null}
    </fieldset>
  );
}
