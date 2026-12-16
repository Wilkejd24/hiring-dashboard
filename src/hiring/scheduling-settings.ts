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

/** Story 14.2: where an interview type happens. Video adds a Google Meet link when the calendar is connected. */
export const INTERVIEW_TYPE_WHERE = ["phone", "video", "in_person"] as const;
export type InterviewTypeWhere = (typeof INTERVIEW_TYPE_WHERE)[number];
export const INTERVIEW_TYPE_WHERE_LABEL: Record<InterviewTypeWhere, string> = { phone: "Phone", video: "Video", in_person: "In person" };
export type InterviewTypeSetting = { id: string; name: string; lengthMinutes: number; where: InterviewTypeWhere };
export const INTERVIEW_TYPES_MAX = 10;
export const INTERVIEW_TYPE_NAME_MAX = 60;

/** Phone screen 30 minutes, Video interview 60, Lunch interview 90. */
export function defaultInterviewTypes(): InterviewTypeSetting[] {
  return [
    { id: "phone-screen", name: "Phone screen", lengthMinutes: 30, where: "phone" },
    { id: "video-interview", name: "Video interview", lengthMinutes: 60, where: "video" },
    { id: "lunch-interview", name: "Lunch interview", lengthMinutes: 90, where: "in_person" },
  ];
}

export type SchedulingSettings = {
  /** Story 14.2: the interview types, in the order the dialog lists them. At least one. */
  interviewTypes: InterviewTypeSetting[];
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
    interviewTypes: defaultInterviewTypes(),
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
  const types = Array.isArray(row.interviewTypes) && row.interviewTypes.length > 0 ? row.interviewTypes : defaults.interviewTypes;
  return {
    interviewTypes: types,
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

const TYPE_ID = /^[A-Za-z0-9-]{1,40}$/;

/** Story 14.2: the type list. One message per wrong row field (`interview_types.0.name`), or one under `interview_types`. A missing list keeps the starters. */
function parseInterviewTypes(value: unknown, errors: SchedulingFieldErrors): InterviewTypeSetting[] | null {
  if (value === undefined) return defaultInterviewTypes();
  if (!Array.isArray(value) || value.length < 1) {
    errors.interview_types = "Keep at least one interview type.";
    return null;
  }
  if (value.length > INTERVIEW_TYPES_MAX) {
    errors.interview_types = `Use ${INTERVIEW_TYPES_MAX} interview types or fewer.`;
    return null;
  }
  const out: InterviewTypeSetting[] = [];
  const seen = new Set<string>();
  const ids = new Set<string>();
  value.forEach((item, i) => {
    const row = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    const name = typeof row.name === "string" ? row.name.trim().replace(/\s+/g, " ") : "";
    if (name.length < 1 || name.length > INTERVIEW_TYPE_NAME_MAX) errors[`interview_types.${i}.name`] = `Enter a name of 1 to ${INTERVIEW_TYPE_NAME_MAX} characters.`;
    else if (seen.has(name.toLowerCase())) errors[`interview_types.${i}.name`] = "Another type already has this name.";
    seen.add(name.toLowerCase());
    const length = parseWholeNumber(row.lengthMinutes);
    if (length === null || length < 15 || length > 240) errors[`interview_types.${i}.length`] = "Enter a whole number from 15 to 240 minutes.";
    const where = (INTERVIEW_TYPE_WHERE as readonly unknown[]).includes(row.where) ? (row.where as InterviewTypeWhere) : null;
    if (!where) errors[`interview_types.${i}.where`] = "Choose Phone, Video or In person.";
    let id = typeof row.id === "string" && TYPE_ID.test(row.id) && !ids.has(row.id) ? row.id : "";
    if (!id) id = `type-${crypto.randomUUID().slice(0, 8)}`;
    ids.add(id);
    if (!errors[`interview_types.${i}.name`] && !errors[`interview_types.${i}.length`] && where && length !== null) out.push({ id, name, lengthMinutes: length, where });
  });
  return Object.keys(errors).some((k) => k.startsWith("interview_types")) ? null : out;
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

  const types = parseInterviewTypes(raw.interviewTypes, errors);

  if (Object.keys(errors).length > 0 || step === null || !types) return { ok: false, errors };
  return { ok: true, settings: { interviewTypes: types, workingHours, ...numbers, slotStepMinutes: step } };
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
  // jsonb does not keep key order, so compare field by field.
  const key = (t: InterviewTypeSetting) => `${t.id}|${t.name}|${t.lengthMinutes}|${t.where}`;
  if (before.interviewTypes.map(key).join("\n") !== after.interviewTypes.map(key).join("\n")) changed.push("interview_types");
  return changed;
}
