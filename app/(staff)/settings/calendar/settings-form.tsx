"use client";

import { useState, useTransition } from "react";
import { announceSaved, ErrorBox, FieldError, inputClass, primaryButton, secondaryButton, textButton } from "../../roles/ui";
import { INTERVIEW_TYPE_WHERE, INTERVIEW_TYPE_WHERE_LABEL, INTERVIEW_TYPES_MAX, type InterviewTypeWhere, type SchedulingSettings } from "@/src/hiring/scheduling-settings";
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
type TypeValue = { id: string; name: string; lengthMinutes: string; where: InterviewTypeWhere };
type Values = {
  types: TypeValue[];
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
    types: initial.interviewTypes.map((t) => ({ id: t.id, name: t.name, lengthMinutes: String(t.lengthMinutes), where: t.where })),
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

  const setType = (i: number, patch: Partial<TypeValue>) => setValues((v) => ({ ...v, types: v.types.map((t, n) => (n === i ? { ...t, ...patch } : t)) }));
  const moveType = (i: number, by: -1 | 1) =>
    setValues((v) => {
      const types = [...v.types];
      [types[i], types[i + by]] = [types[i + by], types[i]];
      return { ...v, types };
    });
  const setDay = (key: DayKey, patch: Partial<DayValue>) => setValues((v) => ({ ...v, days: { ...v.days, [key]: { ...v.days[key], ...patch } } }));
  const setNumber = (key: Exclude<keyof Values, "days" | "types">, value: string) => setValues((v) => ({ ...v, [key]: value }));

  function save() {
    setError(null);
    const workingHours: Record<string, { start: string; end: string } | null> = {};
    for (const { key } of DAYS) workingHours[key] = values.days[key].open ? { start: values.days[key].start, end: values.days[key].end } : null;
    startSaving(async () => {
      try {
        const result = await saveSchedulingSettingsAction({
          workingHours,
          interviewTypes: values.types.map((t) => ({ id: t.id, name: t.name, lengthMinutes: t.lengthMinutes, where: t.where })),
          lengthMinutes: values.lengthMinutes,
          bufferMinutes: values.bufferMinutes,
          minNoticeHours: values.minNoticeHours,
          lookaheadDays: values.lookaheadDays,
          slotStepMinutes: values.slotStepMinutes,
        });
        if (result.ok) {
          setFields({});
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
      <fieldset className="flex min-w-0 flex-col gap-3" data-testid="interview-types">
        <legend className="text-base font-semibold">Interview types</legend>
        <p className="text-sm text-text-muted">Picking a type in the Schedule interview dialog sets the length used for suggested times. Video adds a Google Meet link. Keep at least one.</p>
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {values.types.map((t, i) => {
            const n = i + 1;
            return (
              <li key={t.id || `new-${i}`} className="flex flex-col gap-1 border-b border-divider pb-3 last:border-b-0" data-testid="interview-type-row">
                <div className="grid grid-cols-[minmax(0,1fr)_6rem_8rem] gap-2 max-[759px]:grid-cols-2">
                  <input aria-label={`Type ${n} name`} className={`${inputClass} max-[759px]:col-span-2`} value={t.name} maxLength={60} disabled={saving} onChange={(e) => setType(i, { name: e.target.value })} {...describe(`interview_types.${i}.name`)} />
                  <input aria-label={`Type ${n} length (minutes)`} type="number" inputMode="numeric" className={inputClass} value={t.lengthMinutes} disabled={saving} onChange={(e) => setType(i, { lengthMinutes: e.target.value })} {...describe(`interview_types.${i}.length`)} />
                  <select aria-label={`Type ${n} where`} className={inputClass} value={t.where} disabled={saving} onChange={(e) => setType(i, { where: e.target.value as InterviewTypeWhere })}>
                    {INTERVIEW_TYPE_WHERE.map((w) => (
                      <option key={w} value={w}>
                        {INTERVIEW_TYPE_WHERE_LABEL[w]}
                      </option>
                    ))}
                  </select>
                </div>
                <FieldError id={`interview_types.${i}.name-error`} message={fields[`interview_types.${i}.name`]} />
                <FieldError id={`interview_types.${i}.length-error`} message={fields[`interview_types.${i}.length`]} />
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={textButton} disabled={saving || i === 0} aria-label={`Move up type ${n}`} onClick={() => moveType(i, -1)}>
                    Move up
                  </button>
                  <button type="button" className={textButton} disabled={saving || i === values.types.length - 1} aria-label={`Move down type ${n}`} onClick={() => moveType(i, 1)}>
                    Move down
                  </button>
                  <button type="button" className={textButton} disabled={saving || values.types.length <= 1} aria-label={`Remove type ${n}`} onClick={() => setValues((v) => ({ ...v, types: v.types.filter((_, k) => k !== i) }))}>
                    Remove
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
        <FieldError id="interview_types-error" message={fields.interview_types} />
        <div>
          <button
            type="button"
            className={secondaryButton}
            disabled={saving || values.types.length >= INTERVIEW_TYPES_MAX}
            onClick={() => setValues((v) => ({ ...v, types: [...v.types, { id: "", name: "", lengthMinutes: "60", where: "video" }] }))}
          >
            Add interview type
          </button>
        </div>
      </fieldset>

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
