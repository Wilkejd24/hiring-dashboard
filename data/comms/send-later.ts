import { churchDayLabel, churchWallClock, formatChurchClock, wallToUtc } from "@/data/hiring/slots";
import { MESSAGE_HOLD_MS } from "./model";

/**
 * Send later (Epic 16, story 9): a person picks a day and a time in church time. Kept free of database imports so the
 * dialog can use it.
 *
 * The times offered are quarter hours from 7:00 AM to 9:45 PM. The one-minute tick (worker.ts `jobsForCron`) runs the
 * message release on every quarter hour inside `DATABASE_HOURS` (07:00 to 22:00), so each offered time is honoured by
 * work the database is already awake for: no night-time wake-up and no extra compute (Neon free plan).
 */
export const SEND_LATER_STEP_MINUTES = 15;
export const SEND_LATER_FIRST_MINUTE = 7 * 60;
export const SEND_LATER_LAST_MINUTE = 21 * 60 + 45;
export const SEND_LATER_MAX_DAYS = 60;

export const SEND_LATER_WINDOW = "Choose a time from 7:00 AM to 9:45 PM (Central), on the quarter hour.";
export const SEND_LATER_TOO_SOON = "Choose a time at least 5 minutes from now.";
export const SEND_LATER_TOO_FAR = `Choose a day within the next ${SEND_LATER_MAX_DAYS} days.`;

const clockValue = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

const clockLabel = (minutes: number) => {
  const h = Math.floor(minutes / 60);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(minutes % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

/** Every time that can be picked, as `{ value: "HH:MM", label: "9:15 AM" }`. */
export const SEND_LATER_TIMES: ReadonlyArray<{ value: string; label: string }> = Array.from(
  { length: (SEND_LATER_LAST_MINUTE - SEND_LATER_FIRST_MINUTE) / SEND_LATER_STEP_MINUTES + 1 },
  (_, i) => {
    const minutes = SEND_LATER_FIRST_MINUTE + i * SEND_LATER_STEP_MINUTES;
    return { value: clockValue(minutes), label: clockLabel(minutes) };
  },
);

export type SendLaterTime = { date: string; time: string };

/** The instant for a picked day and time, or why it can't be used. */
export function sendLaterInstant(input: SendLaterTime, now: Date = new Date()): { ok: true; at: Date } | { ok: false; message: string } {
  const match = /^(\d{2}):(\d{2})$/.exec(input.time);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || !match) return { ok: false, message: SEND_LATER_WINDOW };
  const minutes = Number(match[1]) * 60 + Number(match[2]);
  if (minutes < SEND_LATER_FIRST_MINUTE || minutes > SEND_LATER_LAST_MINUTE || minutes % SEND_LATER_STEP_MINUTES !== 0) {
    return { ok: false, message: SEND_LATER_WINDOW };
  }
  const at = wallToUtc(input.date, minutes);
  if (!at || churchWallClock(at).date !== input.date) return { ok: false, message: SEND_LATER_WINDOW };
  if (at.getTime() < now.getTime() + MESSAGE_HOLD_MS) return { ok: false, message: SEND_LATER_TOO_SOON };
  if (at.getTime() > now.getTime() + SEND_LATER_MAX_DAYS * 86_400_000) return { ok: false, message: SEND_LATER_TOO_FAR };
  return { ok: true, at };
}

/** The day and time the dialog starts with: tomorrow at 9:00 AM. */
export function defaultSendLater(now: Date = new Date()): SendLaterTime {
  const today = churchWallClock(now).date;
  const [y, m, d] = today.split("-").map(Number);
  return { date: new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10), time: "09:00" };
}

/** "Wednesday, December 23 at 9:00 AM". */
export function sendLaterLabel(at: Date): string {
  return `${churchDayLabel(churchWallClock(at).date)} at ${formatChurchClock(at)}`;
}

/** What an instant's picker shows. */
export function sendLaterValue(at: Date): SendLaterTime {
  const wall = churchWallClock(at);
  return { date: wall.date, time: clockValue(wall.minutes) };
}
