import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { saveSchedulingSettings } from "@/data/access/calendar";
import { defaultSchedulingSettings, INTERVIEW_LENGTH_DEFAULT, INTERVIEW_LENGTHS, INTERVIEW_TYPES, parseSchedulingSettings, readSchedulingSettingsTx, type SchedulingSettings } from "@/data/hiring/scheduling-settings";
import { getDb } from "@/data/platform/db";
import { actorFor, addUser, auditEvents, ownerDb, resetDatabase } from "./helpers";

function input(settings: SchedulingSettings = defaultSchedulingSettings()) {
  return {
    workingHours: settings.workingHours,
    lengthMinutes: String(settings.lengthMinutes),
    bufferMinutes: String(settings.bufferMinutes),
    minNoticeHours: String(settings.minNoticeHours),
    lookaheadDays: String(settings.lookaheadDays),
    slotStepMinutes: String(settings.slotStepMinutes),
  };
}

beforeEach(async () => {
  await resetDatabase();
  await ownerDb().execute(sql`TRUNCATE TABLE "scheduling_settings", "calendar_connection"`);
});

describe("parseSchedulingSettings (E14-REQ-06)", () => {
  it("accepts the defaults: Mon–Fri 09:00–17:00, 60/15/24/14/30", () => {
    const parsed = parseSchedulingSettings(input());
    expect(parsed).toEqual({ ok: true, settings: defaultSchedulingSettings() });
    const d = defaultSchedulingSettings();
    expect(d.workingHours.mon).toEqual({ start: "09:00", end: "17:00" });
    expect(d.workingHours.sat).toBeNull();
    expect(d.workingHours.sun).toBeNull();
    expect([d.lengthMinutes, d.bufferMinutes, d.minNoticeHours, d.lookaheadDays, d.slotStepMinutes]).toEqual([60, 15, 24, 14, 30]);
  });

  it("gives each wrong field its own message: Tue 17:00–09:00, buffer 200, step 20", () => {
    const bad = input();
    bad.workingHours.tue = { start: "17:00", end: "09:00" };
    bad.bufferMinutes = "200";
    bad.slotStepMinutes = "20";
    const parsed = parseSchedulingSettings(bad);
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(Object.keys(parsed.errors).sort()).toEqual(["buffer_minutes", "slot_step_minutes", "working_hours.tue"]);
    expect(parsed.errors["working_hours.tue"]).toMatch(/before the end/);
  });

  it("refuses a time off the 15-minute boundary, a bad time, and numbers out of range or not whole", () => {
    const bad = input();
    bad.workingHours.mon = { start: "09:10", end: "17:00" };
    bad.workingHours.wed = { start: "9am", end: "17:00" };
    bad.lengthMinutes = "10";
    bad.minNoticeHours = "337";
    bad.lookaheadDays = "0";
    bad.bufferMinutes = "1.5";
    const parsed = parseSchedulingSettings(bad);
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(Object.keys(parsed.errors).sort()).toEqual(["buffer_minutes", "length_minutes", "lookahead_days", "min_notice_hours", "working_hours.mon", "working_hours.wed"]);
    expect(parsed.errors["working_hours.mon"]).toMatch(/quarter hour/);
  });
});

describe("saving the settings (E14-REQ-06, 08)", () => {
  it("with no row, reads the defaults", async () => {
    expect(await readSchedulingSettingsTx(getDb())).toEqual(defaultSchedulingSettings());
  });

  it("refuses bad input with three field messages and leaves the row unchanged", async () => {
    const hm = actorFor(await addUser({ email: "hm@example.org", appRole: "hiring_manager" }));
    const bad = input();
    bad.workingHours.tue = { start: "17:00", end: "09:00" };
    bad.bufferMinutes = "200";
    bad.slotStepMinutes = "20";
    const result = await saveSchedulingSettings(hm, bad);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(Object.keys(result.error.fields ?? {})).toHaveLength(3);
    const rows = await getDb().execute(sql`select count(*)::int as n from scheduling_settings`);
    expect(rows.rows[0].n).toBe(0);
    expect(await readSchedulingSettingsTx(getDb())).toEqual(defaultSchedulingSettings());
  });

  it("saves, records scheduling_settings.changed with the field names only, and records nothing for a save that changes nothing", async () => {
    const hm = actorFor(await addUser({ email: "hm@example.org", appRole: "hiring_manager" }));
    const next = defaultSchedulingSettings();
    next.workingHours.sat = { start: "10:00", end: "12:00" };
    next.lengthMinutes = 45;
    const saved = await saveSchedulingSettings(hm, input(next));
    expect(saved).toEqual({ ok: true, data: { changed: ["working_hours.sat", "length_minutes"] } });
    expect(await readSchedulingSettingsTx(getDb())).toEqual(next);

    const again = await saveSchedulingSettings(hm, input(next));
    expect(again).toEqual({ ok: true, data: { changed: [] } });

    const events = (await auditEvents()).filter((e) => e.action === "scheduling_settings.changed");
    expect(events).toHaveLength(1);
    expect(events[0].outcome).toBe("allowed");
    expect(events[0].details).toEqual({ fields: ["working_hours.sat", "length_minutes"] });
    expect(JSON.stringify(events[0].details)).not.toContain("10:00");
  });

  it("refuses an interviewer and records the refusal", async () => {
    const ian = actorFor(await addUser({ email: "ian@example.org", appRole: "interviewer" }));
    await expect(saveSchedulingSettings(ian, input())).rejects.toMatchObject({ code: "forbidden" });
    const refusals = (await auditEvents()).filter((e) => e.outcome === "refused" && e.action === "scheduling_settings.changed");
    expect(refusals).toHaveLength(1);
  });
});

describe("interview types and lengths", () => {
  it("settings no longer carry a type list; a posted one is ignored", async () => {
    expect(await readSchedulingSettingsTx(getDb())).not.toHaveProperty("interviewTypes");
    const parsed = parseSchedulingSettings({ ...input(), interviewTypes: [] });
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.settings).not.toHaveProperty("interviewTypes");
  });

  it("the fixed types are Phone, Video, In person and the lengths 30, 60, 90 with 60 the default", () => {
    expect(INTERVIEW_TYPES.map((t) => t.label)).toEqual(["Phone", "Video", "In person"]);
    expect(INTERVIEW_LENGTHS).toEqual([30, 60, 90]);
    expect(INTERVIEW_LENGTH_DEFAULT).toBe(60);
  });
});
