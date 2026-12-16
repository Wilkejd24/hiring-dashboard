import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { saveSchedulingSettings } from "@/src/access/calendar";
import { defaultSchedulingSettings, parseSchedulingSettings, readSchedulingSettingsTx, type SchedulingSettings } from "@/src/hiring/scheduling-settings";
import { getDb } from "@/src/platform/db";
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

describe("interview types (story 14.2)", () => {
  const withTypes = (interviewTypes: unknown) => ({ ...input(), interviewTypes });

  it("start as Phone screen 30, Video interview 60, Lunch interview 90", async () => {
    expect((await readSchedulingSettingsTx(getDb())).interviewTypes.map((t) => [t.name, t.lengthMinutes, t.where])).toEqual([
      ["Phone screen", 30, "phone"],
      ["Video interview", 60, "video"],
      ["Lunch interview", 90, "in_person"],
    ]);
  });

  it("keeps at least one, refuses duplicate names, bad lengths and unknown places, with a message under each field", () => {
    expect(parseSchedulingSettings(withTypes([]))).toMatchObject({ ok: false, errors: { interview_types: "Keep at least one interview type." } });
    const bad = parseSchedulingSettings(
      withTypes([
        { name: "Panel", lengthMinutes: "60", where: "video" },
        { name: " panel ", lengthMinutes: "5", where: "boat" },
      ]),
    );
    expect(bad).toMatchObject({
      ok: false,
      errors: { "interview_types.1.name": "Another type already has this name.", "interview_types.1.length": expect.any(String), "interview_types.1.where": expect.any(String) },
    });
  });

  it("saves in the order given, with the names, lengths and places; audits only the field name", async () => {
    const hm = actorFor(await addUser({ email: "hm@example.org", appRole: "hiring_manager" }));
    const types = [
      { id: "lunch-interview", name: "Lunch interview", lengthMinutes: 90, where: "in_person" },
      { id: "", name: "Second look", lengthMinutes: "45", where: "video" },
    ];
    const saved = await saveSchedulingSettings(hm, withTypes(types));
    expect(saved).toEqual({ ok: true, data: { changed: ["interview_types"] } });
    const read = (await readSchedulingSettingsTx(getDb())).interviewTypes;
    expect(read.map((t) => [t.name, t.lengthMinutes, t.where])).toEqual([["Lunch interview", 90, "in_person"], ["Second look", 45, "video"]]);
    expect(read[1].id).toMatch(/^type-[0-9a-f]{8}$/);
    const [event] = (await auditEvents()).filter((e) => e.action === "scheduling_settings.changed");
    expect(event.details).toEqual({ fields: ["interview_types"] });
  });
});
