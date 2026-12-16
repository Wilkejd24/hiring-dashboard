import { schedulingSettings } from "./schema";
import type { DbOrTx } from "@/src/core/audit";

/**
 * Epic 14, story 14.1 (E14-REQ-06): the scheduling settings, kept on Settings >
 * Calendar. Working hours are church time (`America/Chicago`, D14-9) as written
 * on the wall: "09:00" means nine in the morning in Central Time, whatever the
 * server's own zone. A missing row reads as the defaults below.
 */

export const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export type Weekday = (typeof WEEKDAYS)[number];

export const WEEKDAY_LABELS: Record<Weekday, string> = {
  mon: "Monday",
  tue: "Tuesday",
  wed: "Wednesday",
  thu: "Thursday",
  fri: "Friday",
  sat: "Saturday",
  sun: "Sunday",
};

/** A day off is `null`; an open day has a start before its end, both `HH:MM`. */
export type DayHours = { start: string; end: string } | null;
export type SchedulingWorkingHours = Record<Weekday, DayHours>;

/** The fixed interview types: Phone, Video, In person. The stored `interview.type_name` is the label. */
export const INTERVIEW_TYPES = [
  { id: "phone", label: "Phone" },
  { id: "video", label: "Video" },
  { id: "in_person", label: "In person" },
] as const;
export type InterviewTypeId = (typeof INTERVIEW_TYPES)[number]["id"];
export function interviewTypeLabel(id: unknown): string | null {
  return INTERVIEW_TYPES.find((t) => t.id === id)?.label ?? null;
}

/** The only interview lengths, in minutes. */
export const INTERVIEW_LENGTHS = [30, 60, 90] as const;
export const INTERVIEW_LENGTH_DEFAULT = 60;

export type SchedulingSettings = {
  workingHours: SchedulingWorkingHours;
  lengthMinutes: number;
  bufferMinutes: number;
  minNoticeHours: number;
  lookaheadDays: number;
  slotStepMinutes: number;
};

/** The numbers' allowed ranges; the database checks the same ones. */
export const SETTING_RANGES = {
  lengthMinutes: { min: 15, max: 240, label: "Interview length", unit: "minutes" },
  bufferMinutes: { min: 0, max: 120, label: "Buffer", unit: "minutes" },
  minNoticeHours: { min: 0, max: 336, label: "Minimum notice", unit: "hours" },
  lookaheadDays: { min: 1, max: 60, label: "Lookahead", unit: "days" },
} as const;
export const SLOT_STEPS = [15, 30, 60] as const;

/** Mon–Fri 09:00–17:00, Sat and Sun off, 60 minutes, 15-minute buffer, 24 hours' notice, 14 days ahead, 30-minute steps. */
export function defaultSchedulingSettings(): SchedulingSettings {
  const open = (): DayHours => ({ start: "09:00", end: "17:00" });
  return {
    workingHours: { mon: open(), tue: open(), wed: open(), thu: open(), fri: open(), sat: null, sun: null },
    lengthMinutes: 60,
    bufferMinutes: 15,
    minNoticeHours: 24,
    lookaheadDays: 14,
    slotStepMinutes: 30,
  };
}

/** The saved settings, or the defaults when nothing was saved yet. */
export async function readSchedulingSettingsTx(tx: DbOrTx): Promise<SchedulingSettings> {
  const [row] = await tx.select().from(schedulingSettings).limit(1);
  if (!row) return defaultSchedulingSettings();
  const defaults = defaultSchedulingSettings();
  const workingHours = { ...defaults.workingHours };
  for (const day of WEEKDAYS) {
    const value = (row.workingHours as Partial<SchedulingWorkingHours> | null)?.[day];
    if (value === undefined) continue;
    workingHours[day] = value;
  }
  return {
    workingHours,
    lengthMinutes: row.lengthMinutes,
    bufferMinutes: row.bufferMinutes,
    minNoticeHours: row.minNoticeHours,
    lookaheadDays: row.lookaheadDays,
    slotStepMinutes: row.slotStepMinutes,
  };
}

export type SchedulingFieldErrors = Record<string, string>;

/** The form's field keys: `working_hours.mon`, `length_minutes`, and so on. */
export const FIELD_KEYS = {
  lengthMinutes: "length_minutes",
  bufferMinutes: "buffer_minutes",
  minNoticeHours: "min_notice_hours",
  lookaheadDays: "lookahead_days",
  slotStepMinutes: "slot_step_minutes",
} as const;

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

function minutesOf(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

function parseWholeNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isInteger(value) ? value : null;
  if (typeof value === "string" && /^\d{1,6}$/.test(value.trim())) return Number(value.trim());
  return null;
}

function parseDay(value: unknown): { ok: true; hours: DayHours } | { ok: false; message: string } {
  if (value === null || value === undefined) return { ok: true, hours: null };
  if (typeof value !== "object") return { ok: false, message: "Enter a start and an end time." };
  const { start, end } = value as { start?: unknown; end?: unknown };
  if (typeof start !== "string" || typeof end !== "string" || !TIME.test(start.trim()) || !TIME.test(end.trim())) {
    return { ok: false, message: "Enter a start and an end time, like 09:00." };
  }
  const s = start.trim();
  const e = end.trim();
  if (minutesOf(s) % 15 !== 0 || minutesOf(e) % 15 !== 0) return { ok: false, message: "Use times on the quarter hour: :00, :15, :30 or :45." };
  if (minutesOf(s) >= minutesOf(e)) return { ok: false, message: "The start must be before the end." };
  return { ok: true, hours: { start: s, end: e } };
}

/**
 * Validates the form input (E14-REQ-06). Every problem gets a message under its
 * own field, so the form can show all of them at once; nothing is saved unless
 * there are none. Numbers may arrive as text from the form.
 */
export function parseSchedulingSettings(input: unknown): { ok: true; settings: SchedulingSettings } | { ok: false; errors: SchedulingFieldErrors } {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const errors: SchedulingFieldErrors = {};
  const workingHours = {} as SchedulingWorkingHours;
  const days = (raw.workingHours && typeof raw.workingHours === "object" ? raw.workingHours : {}) as Record<string, unknown>;
  for (const day of WEEKDAYS) {
    const parsed = parseDay(days[day]);
    if (parsed.ok) workingHours[day] = parsed.hours;
    else errors[`working_hours.${day}`] = parsed.message;
  }

  const numbers = {} as Record<keyof typeof SETTING_RANGES, number>;
  for (const key of Object.keys(SETTING_RANGES) as (keyof typeof SETTING_RANGES)[]) {
    const range = SETTING_RANGES[key];
    const value = parseWholeNumber(raw[key]);
    if (value === null || value < range.min || value > range.max) {
      errors[FIELD_KEYS[key]] = `Enter a whole number from ${range.min} to ${range.max} ${range.unit}.`;
    } else numbers[key] = value;
  }
  const step = parseWholeNumber(raw.slotStepMinutes);
  if (step === null || !(SLOT_STEPS as readonly number[]).includes(step)) errors[FIELD_KEYS.slotStepMinutes] = "Choose 15, 30 or 60 minutes.";

  if (Object.keys(errors).length > 0 || step === null) return { ok: false, errors };
  return { ok: true, settings: { workingHours, ...numbers, slotStepMinutes: step } };
}

/** The names of the fields that differ, for the audit event: field names only, never values (E14-REQ-08). */
export function changedSettingFields(before: SchedulingSettings, after: SchedulingSettings): string[] {
  const changed: string[] = [];
  for (const day of WEEKDAYS) {
    const a = before.workingHours[day];
    const b = after.workingHours[day];
    if (a?.start !== b?.start || a?.end !== b?.end || (a === null) !== (b === null)) changed.push(`working_hours.${day}`);
  }
  for (const key of Object.keys(FIELD_KEYS) as (keyof typeof FIELD_KEYS)[]) {
    if (before[key] !== after[key]) changed.push(FIELD_KEYS[key]);
  }
  return changed;
}
