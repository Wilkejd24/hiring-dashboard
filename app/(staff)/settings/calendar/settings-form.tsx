"use client";

import { useState, useTransition } from "react";
import { announceSaved } from "@/components/display/saved-message";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { inputClass, primaryButton } from "@/components/controls/styles";
import { useChanged, useUnsavedGuard } from "@/components/unsaved-work/leaving";
import type { SchedulingSettings } from "@/data/hiring/scheduling-settings";
import { saveSchedulingSettingsAction } from "./actions";

const CONNECTION = "Couldn't reach the dashboard. Check your connection and try again.";

const DAYS = [
  { key: "mon", label: "Monday" },
  { key: "tue", label: "Tuesday" },
  { key: "wed", label: "Wednesday" },
  { key: "thu", label: "Thursday" },
  { key: "fri", label: "Friday" },
  { key: "sat", label: "Saturday" },
  { key: "sun", label: "Sunday" },
] as const;
type DayKey = (typeof DAYS)[number]["key"];

type DayValue = { open: boolean; start: string; end: string };
type Values = {
  days: Record<DayKey, DayValue>;
  lengthMinutes: string;
  bufferMinutes: string;
  minNoticeHours: string;
  lookaheadDays: string;
  slotStepMinutes: string;
};

const NUMBER_FIELDS = [
  { key: "lengthMinutes", name: "length_minutes", label: "Interview length", unit: "minutes" },
  { key: "bufferMinutes", name: "buffer_minutes", label: "Buffer before and after", unit: "minutes" },
  { key: "minNoticeHours", name: "min_notice_hours", label: "Minimum notice", unit: "hours" },
  { key: "lookaheadDays", name: "lookahead_days", label: "How far ahead to offer times", unit: "days" },
] as const;

function start(initial: SchedulingSettings): Values {
  const days = {} as Record<DayKey, DayValue>;
  for (const { key } of DAYS) {
    const hours = initial.workingHours[key];
    days[key] = { open: hours !== null, start: hours?.start ?? "09:00", end: hours?.end ?? "17:00" };
  }
  return {
    days,
    lengthMinutes: String(initial.lengthMinutes),
    bufferMinutes: String(initial.bufferMinutes),
    minNoticeHours: String(initial.minNoticeHours),
    lookaheadDays: String(initial.lookaheadDays),
    slotStepMinutes: String(initial.slotStepMinutes),
  };
}

/**
 * E14-REQ-06: the scheduling settings. Times are church time (Central Time).
 * The server checks every field and sends back one message under each field
 * that is wrong; the form keeps what was typed. Saves even when Google is not
 * set up, because the email-invite path uses these settings too (E14-REQ-07).
 */
export function SettingsForm({ initial }: { initial: SchedulingSettings }) {
  const [values, setValues] = useState<Values>(() => start(initial));
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const [kept, setKept] = useState(values);
  useUnsavedGuard(useChanged(values, kept) && !saving, "Discard your changes to these settings?");

  const setDay = (key: DayKey, patch: Partial<DayValue>) => setValues((v) => ({ ...v, days: { ...v.days, [key]: { ...v.days[key], ...patch } } }));
  const setNumber = (key: Exclude<keyof Values, "days">, value: string) => setValues((v) => ({ ...v, [key]: value }));

  function save() {
    setError(null);
    const workingHours: Record<string, { start: string; end: string } | null> = {};
    for (const { key } of DAYS) workingHours[key] = values.days[key].open ? { start: values.days[key].start, end: values.days[key].end } : null;
    startSaving(async () => {
      try {
        const result = await saveSchedulingSettingsAction({
          workingHours,
          lengthMinutes: values.lengthMinutes,
          bufferMinutes: values.bufferMinutes,
          minNoticeHours: values.minNoticeHours,
          lookaheadDays: values.lookaheadDays,
          slotStepMinutes: values.slotStepMinutes,
        });
        if (result.ok) {
          setFields({});
          setKept(values);
          announceSaved("Settings saved");
          return;
        }
        const f = result.error.fields ?? {};
        setFields(f);
        setError(Object.keys(f).length > 0 ? null : result.error.message);
      } catch {
        setError(CONNECTION);
      }
    });
  }

  const describe = (name: string) => (fields[name] ? { "aria-invalid": true as const, "aria-describedby": `${name}-error` } : {});

  return (
    <form
      noValidate
      className="flex flex-col gap-6"
      data-testid="scheduling-settings-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!saving) save();
      }}
    >
      <fieldset className="flex min-w-0 flex-col gap-3">
        <legend className="text-base font-semibold">Working hours</legend>
        <p className="text-sm text-text-muted">Times are Central Time, the church&apos;s time. Interviews are offered only inside these hours.</p>
        <div className="flex flex-col gap-3">
          {DAYS.map(({ key, label }) => {
            const day = values.days[key];
            const name = `working_hours.${key}`;
            return (
              <div key={key} className="flex flex-col gap-1">
                <div className="grid grid-cols-[9rem_minmax(0,1fr)_minmax(0,1fr)] items-center gap-3 max-[759px]:grid-cols-2">
                  <label className="flex min-h-9 items-center gap-2 text-base max-[759px]:col-span-2 max-[759px]:min-h-11">
                    <input type="checkbox" className="size-4 accent-brand" checked={day.open} disabled={saving} onChange={(e) => setDay(key, { open: e.target.checked })} />
                    {label}
                  </label>
                  {day.open ? (
                    <>
                      <input
                        type="time"
                        step={900}
                        aria-label={`${label} start`}
                        className={inputClass}
                        value={day.start}
                        disabled={saving}
                        onChange={(e) => setDay(key, { start: e.target.value })}
                        {...describe(name)}
                      />
                      <input
                        type="time"
                        step={900}
                        aria-label={`${label} end`}
                        className={inputClass}
                        value={day.end}
                        disabled={saving}
                        onChange={(e) => setDay(key, { end: e.target.value })}
                        {...describe(name)}
                      />
                    </>
                  ) : (
                    <span className="col-span-2 text-sm text-text-muted max-[759px]:col-span-2">Day off</span>
                  )}
                </div>
                <FieldError id={`${name}-error`} message={fields[name]} />
              </div>
            );
          })}
        </div>
      </fieldset>

      <div className="grid max-w-[44rem] grid-cols-2 gap-x-4 gap-y-4 max-[759px]:grid-cols-1">
        {NUMBER_FIELDS.map(({ key, name, label, unit }) => (
          <div key={key}>
            <label htmlFor={`setting-${name}`} className="eyebrow block">
              {label} ({unit})
            </label>
            <input
              id={`setting-${name}`}
              type="number"
              inputMode="numeric"
              className={inputClass}
              value={values[key]}
              disabled={saving}
              onChange={(e) => setNumber(key, e.target.value)}
              {...describe(name)}
            />
            <FieldError id={`${name}-error`} message={fields[name]} />
          </div>
        ))}
        <div>
          <label htmlFor="setting-slot_step_minutes" className="eyebrow block">
            Offer a time every
          </label>
          <select
            id="setting-slot_step_minutes"
            className={inputClass}
            value={values.slotStepMinutes}
            disabled={saving}
            onChange={(e) => setNumber("slotStepMinutes", e.target.value)}
            {...describe("slot_step_minutes")}
          >
            <option value="15">15 minutes</option>
            <option value="30">30 minutes</option>
            <option value="60">60 minutes</option>
          </select>
          <FieldError id="slot_step_minutes-error" message={fields.slot_step_minutes} />
        </div>
      </div>

      {error ? <ErrorBox>{error}</ErrorBox> : null}
      <div>
        <button type="submit" className={primaryButton} disabled={saving}>
          {saving ? "Saving…" : "Save settings"}
        </button>
      </div>
    </form>
  );
}
