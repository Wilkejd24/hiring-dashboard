import { describe, expect, it } from "vitest";
import { suggestSlots, slotWindow, touchesBusy, wallToUtc, weekdayOf, churchWallClock, formatChurchWhen, type SlotInput } from "@/data/hiring/slots";
import { defaultSchedulingSettings } from "@/data/hiring/scheduling-settings";

/**
 * Story 14.2 (E14-REQ-12): the pure slot rule. No database. Dates in January are
 * Central Standard Time (UTC-6); after 2027-03-14 they are Daylight Time (UTC-5).
 */

const base = defaultSchedulingSettings();
const settings = (over: Partial<SlotInput["settings"]> = {}): SlotInput["settings"] => ({
  workingHours: { ...base.workingHours },
  bufferMinutes: 15,
  minNoticeHours: 0,
  lookaheadDays: 7,
  slotStepMinutes: 30,
  ...over,
});
const only = (day: keyof SlotInput["settings"]["workingHours"], start: string, end: string) => {
  const hours = { mon: null, tue: null, wed: null, thu: null, fri: null, sat: null, sun: null } as SlotInput["settings"]["workingHours"];
  hours[day] = { start, end };
  return hours;
};
const iso = (d: Date) => d.toISOString();
/** The church wall time of each start, as "HH:MM". */
const clocks = (starts: Date[]) =>
  starts.map((d) => {
    const w = churchWallClock(d);
    return `${String(Math.floor(w.minutes / 60)).padStart(2, "0")}:${String(w.minutes % 60).padStart(2, "0")}`;
  });

describe("suggestSlots (E14-REQ-12)", () => {
  it("basic: Monday 09:00-17:00, 60 minutes, 15 minute buffer, busy 10:00-11:00", () => {
    const days = suggestSlots({
      now: new Date("2027-01-10T18:00:00Z"), // Sunday noon
      busy: [{ start: new Date("2027-01-11T16:00:00Z"), end: new Date("2027-01-11T17:00:00Z") }], // Monday 10:00-11:00
      settings: settings({ workingHours: only("mon", "09:00", "17:00"), lookaheadDays: 3 }),
      lengthMinutes: 60,
    });
    expect(days.map((d) => d.date)).toEqual(["2027-01-11"]);
    expect(clocks(days[0].starts)).toEqual(["11:30", "12:00", "12:30", "13:00", "13:30", "14:00", "14:30", "15:00", "15:30", "16:00"]);
    expect(days[0].label).toBe("Monday, January 11");
  });

  it("notice: 24 hours' notice from Monday 10:00 offers nothing before Tuesday 10:00", () => {
    const days = suggestSlots({
      now: new Date("2027-01-11T16:00:00Z"), // Monday 10:00
      busy: [],
      settings: settings({ minNoticeHours: 24 }),
      lengthMinutes: 60,
    });
    expect(days[0].date).toBe("2027-01-12");
    expect(iso(days[0].starts[0])).toBe("2027-01-12T16:00:00.000Z");
  });

  it("DST spring: Sunday 13:00-15:00 on 2027-03-14 starts at 13:00 and 14:00 Central = 18:00Z and 19:00Z", () => {
    const days = suggestSlots({
      now: new Date("2027-03-13T18:00:00Z"),
      busy: [],
      settings: settings({ workingHours: only("sun", "13:00", "15:00"), slotStepMinutes: 60, lookaheadDays: 2, bufferMinutes: 0 }),
      lengthMinutes: 60,
    });
    expect(days).toHaveLength(1);
    expect(days[0].starts.map(iso)).toEqual(["2027-03-14T18:00:00.000Z", "2027-03-14T19:00:00.000Z"]);
  });

  it("DST fall: Sunday 13:00-15:00 on 2027-11-07 starts at 13:00 Central = 19:00Z", () => {
    const days = suggestSlots({
      now: new Date("2027-11-06T18:00:00Z"),
      busy: [],
      settings: settings({ workingHours: only("sun", "13:00", "15:00"), slotStepMinutes: 60, lookaheadDays: 2, bufferMinutes: 0 }),
      lengthMinutes: 60,
    });
    expect(days[0].starts.map(iso)).toEqual(["2027-11-07T19:00:00.000Z", "2027-11-07T20:00:00.000Z"]);
  });

  it("buffer: step 60, length 60, buffer 15, busy 08:30-09:50 refuses 09:00 and 10:00; the first start is 11:00", () => {
    const days = suggestSlots({
      now: new Date("2027-01-10T18:00:00Z"),
      busy: [{ start: new Date("2027-01-11T14:30:00Z"), end: new Date("2027-01-11T15:50:00Z") }],
      settings: settings({ workingHours: only("mon", "08:00", "17:00"), slotStepMinutes: 60, lookaheadDays: 3 }),
      lengthMinutes: 60,
    });
    expect(clocks(days[0].starts)[0]).toBe("11:00");
    expect(clocks(days[0].starts)).not.toContain("09:00");
    expect(clocks(days[0].starts)).not.toContain("10:00");
  });

  it("a start on the spring-forward gap does not exist and is skipped", () => {
    expect(wallToUtc("2027-03-14", 2 * 60 + 30)).toBeNull();
    expect(wallToUtc("2027-03-14", 3 * 60)?.toISOString()).toBe("2027-03-14T08:00:00.000Z");
  });

  it("the window runs from local today to today plus the lookahead; a far day is not offered", () => {
    const now = new Date("2027-01-10T18:00:00Z");
    const days = suggestSlots({ now, busy: [], settings: settings({ lookaheadDays: 1 }), lengthMinutes: 60 });
    expect(days.map((d) => d.date)).toEqual(["2027-01-11"]);
    const { timeMin, timeMax } = slotWindow(now, 1);
    expect(timeMin.toISOString()).toBe("2027-01-10T06:00:00.000Z");
    expect(timeMax.toISOString()).toBe("2027-01-12T06:00:00.000Z");
  });

  it("helpers: weekday, buffer overlap, church time label", () => {
    expect(weekdayOf("2027-01-11")).toBe("mon");
    expect(weekdayOf("2027-01-10")).toBe("sun");
    const busy = [{ start: new Date("2027-01-11T16:00:00Z"), end: new Date("2027-01-11T17:00:00Z") }];
    expect(touchesBusy(new Date("2027-01-11T17:10:00Z"), new Date("2027-01-11T18:00:00Z"), busy, 15)).toBe(true);
    expect(touchesBusy(new Date("2027-01-11T17:15:00Z"), new Date("2027-01-11T18:00:00Z"), busy, 15)).toBe(false);
    expect(formatChurchWhen(new Date("2027-03-14T19:00:00Z"))).toBe("Sunday, March 14, 2027 at 2:00 PM CDT");
  });
});
