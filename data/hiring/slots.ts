import { CHURCH_TIME_ZONE } from "@/data/core/church-date";
import type { Weekday, SchedulingSettings } from "./scheduling-settings";

// Local copy: scheduling-settings.ts imports the database schema, which must not reach the browser bundle.
const WEEKDAYS: readonly Weekday[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

/**
 * Epic 14, story 14.2 (E14-REQ-12): suggested interview times. Pure: no
 * database, no clock, no Google. Working hours are church wall-clock time
 * (`America/Chicago`, D14-9), so a "13:00" start is 18:00Z in summer and 19:00Z
 * in winter, and the rule keeps working across a daylight-saving change.
 */

export type BusyInterval = { start: Date; end: Date };

export type SlotInput = {
  now: Date;
  busy: readonly BusyInterval[];
  settings: Pick<SchedulingSettings, "workingHours" | "bufferMinutes" | "minNoticeHours" | "lookaheadDays" | "slotStepMinutes">;
  lengthMinutes: number;
};

export type SlotDay = {
  /** The church day, `YYYY-MM-DD`. */
  date: string;
  /** For example "Tuesday, March 9". */
  label: string;
  starts: Date[];
};

const zoneParts = new Intl.DateTimeFormat("en-US", {
  timeZone: CHURCH_TIME_ZONE,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

/** The church wall clock at an instant. */
export function churchWallClock(at: Date): { date: string; minutes: number } {
  const parts: Record<string, string> = {};
  for (const p of zoneParts.formatToParts(at)) parts[p.type] = p.value;
  return { date: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

function dateParts(date: string): [number, number, number] {
  const [y, m, d] = date.split("-").map(Number);
  return [y, m, d];
}

/** `date` moved by whole days (`YYYY-MM-DD`). */
export function addDays(date: string, days: number): string {
  const [y, m, d] = dateParts(date);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** The weekday of a church date. */
export function weekdayOf(date: string): Weekday {
  const [y, m, d] = dateParts(date);
  const sunFirst = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return WEEKDAYS[(sunFirst + 6) % 7];
}

/**
 * The instant of a church wall-clock time, or null when that time does not
 * exist (the hour skipped when clocks go forward). In the repeated hour of the
 * fall change the first occurrence is returned.
 */
export function wallToUtc(date: string, minutes: number): Date | null {
  const [y, m, d] = dateParts(date);
  const naive = Date.UTC(y, m - 1, d, 0, minutes);
  for (const guess of [naive + 6 * 3600_000, naive + 5 * 3600_000]) {
    const at = new Date(guess);
    const wall = churchWallClock(at);
    if (wall.date === date && wall.minutes === minutes) {
      // The earlier of two matching instants (the repeated hour).
      const earlier = new Date(guess - 3600_000);
      const earlierWall = churchWallClock(earlier);
      return earlierWall.date === date && earlierWall.minutes === minutes ? earlier : at;
    }
  }
  return null;
}

const dayLabel = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" });

/** "Tuesday, March 9" for a church date. */
export function churchDayLabel(date: string): string {
  const [y, m, d] = dateParts(date);
  return dayLabel.format(new Date(Date.UTC(y, m - 1, d)));
}

const hhmm = (time: string) => {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
};

/** True when [start, end) comes within `bufferMinutes` of a busy block. */
export function touchesBusy(start: Date, end: Date, busy: readonly BusyInterval[], bufferMinutes: number): boolean {
  const from = start.getTime() - bufferMinutes * 60_000;
  const to = end.getTime() + bufferMinutes * 60_000;
  return busy.some((b) => b.start.getTime() < to && b.end.getTime() > from);
}

/** True when [start, end) overlaps a busy block (no buffer): the "You're busy then" test. */
export function overlapsBusy(start: Date, end: Date, busy: readonly BusyInterval[]): boolean {
  return touchesBusy(start, end, busy, 0);
}

/** The window free/busy is read for: from the start of the church's today to the end of today + lookahead days. */
export function slotWindow(now: Date, lookaheadDays: number): { timeMin: Date; timeMax: Date } {
  const today = churchWallClock(now).date;
  const timeMin = wallToUtc(today, 0) ?? now;
  const timeMax = wallToUtc(addDays(today, lookaheadDays + 1), 0) ?? new Date(timeMin.getTime() + (lookaheadDays + 1) * 86_400_000);
  return { timeMin, timeMax };
}

/** E14-REQ-12: the free starts, by church day (days with none are left out). */
export function suggestSlots(input: SlotInput): SlotDay[] {
  const { now, busy, settings, lengthMinutes } = input;
  const earliest = now.getTime() + settings.minNoticeHours * 3600_000;
  const today = churchWallClock(now).date;
  const days: SlotDay[] = [];
  for (let i = 0; i <= settings.lookaheadDays; i++) {
    const date = addDays(today, i);
    const hours = settings.workingHours[weekdayOf(date)];
    if (!hours) continue;
    const open = hhmm(hours.start);
    const close = hhmm(hours.end);
    const starts: Date[] = [];
    // Steps count from local midnight, so a 30-minute step lands on :00 and :30.
    const first = Math.ceil(open / settings.slotStepMinutes) * settings.slotStepMinutes;
    for (let m = first; m + lengthMinutes <= close; m += settings.slotStepMinutes) {
      const start = wallToUtc(date, m);
      if (!start || start.getTime() < earliest) continue;
      const end = new Date(start.getTime() + lengthMinutes * 60_000);
      if (touchesBusy(start, end, busy, settings.bufferMinutes)) continue;
      starts.push(start);
    }
    if (starts.length > 0) days.push({ date, label: churchDayLabel(date), starts });
  }
  return days;
}

const clock = new Intl.DateTimeFormat("en-US", { timeZone: CHURCH_TIME_ZONE, hour: "numeric", minute: "2-digit" });
const longDay = new Intl.DateTimeFormat("en-US", { timeZone: CHURCH_TIME_ZONE, weekday: "long", month: "long", day: "numeric", year: "numeric" });
const zoneName = new Intl.DateTimeFormat("en-US", { timeZone: CHURCH_TIME_ZONE, timeZoneName: "short" });

/** "2:00 PM" in church time. */
export function formatChurchClock(at: Date): string {
  return clock.format(at);
}

/** "Tuesday, March 9, 2027 at 2:00 PM CST": church time, with the zone (D14-9). */
export function formatChurchWhen(at: Date): string {
  const zone = zoneName.formatToParts(at).find((p) => p.type === "timeZoneName")?.value ?? "";
  return `${longDay.format(at)} at ${clock.format(at)} ${zone}`.trim();
}
