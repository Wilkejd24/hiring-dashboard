// Staff offer times, and the candidate sees the ones still free.

import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { offerInterview } from "@/data/access/interview-offers";
import { getPickTimes } from "@/data/access/interview-pick-times";
import { message } from "@/data/comms/schema";
import { application, calendarConnection, interview, interviewInterviewer, interviewSlot } from "@/data/hiring/schema";
import { pickableDays } from "@/data/hiring/interview-offers";
import { defaultSchedulingSettings } from "@/data/hiring/scheduling-settings";
import { getDb } from "@/data/platform/db";
import { freshFakeState, readFakeState, writeFakeState } from "@/data/platform/google-calendar/fake-state";
import { addCandidateOk } from "./helpers";
import { flush, world, startIn, slotsForm, emails, events, tokenFor, offer, ctx, setUpFile } from "./interview-pick-setup";

setUpFile();

describe("offer times (E14-REQ-40, 41)", () => {
  it("refuses 1 time, 7 times and a time inside the minimum notice, with field messages; nothing is saved", async () => {
    const { hm, sam } = await world();
    const one = await offerInterview(hm, sam, slotsForm({ slots: [startIn(3).toISOString()] }));
    expect(one).toMatchObject({ ok: false, error: { code: "invalid_input", fields: { slots: expect.stringContaining("2 to 6") } } });
    const seven = await offerInterview(hm, sam, slotsForm({ slots: Array.from({ length: 7 }, (_, i) => startIn(3 + i).toISOString()) }));
    expect(seven).toMatchObject({ ok: false, error: { fields: { slots: expect.stringContaining("2 to 6") } } });
    const soon = await offerInterview(hm, sam, slotsForm({ slots: [new Date(Date.now() + 2 * 3600_000).toISOString(), startIn(3).toISOString()] }));
    expect(soon).toMatchObject({ ok: false, error: { fields: { slots: expect.stringContaining("at least 24 hours") } } });
    const dup = await offerInterview(hm, sam, slotsForm({ slots: [startIn(3).toISOString(), startIn(3).toISOString()] }));
    expect(dup).toMatchObject({ ok: false, error: { fields: { slots: expect.any(String) } } });
    expect(await getDb().select().from(interview)).toEqual([]);
    expect(await emails()).toEqual([]);
  });

  it("Only these times: saves Offered with 3 slots, no event, one email to the candidate with the personal link, stored copy hides it", async () => {
    const { hm, pat, sam } = await world();
    const result = await offerInterview(hm, sam, slotsForm({ interviewerIds: [pat.id] }));
    expect(result.ok, JSON.stringify(result)).toBe(true);
    if (!result.ok) return;
    await flush();

    const [row] = await getDb().select().from(interview);
    expect(row).toMatchObject({ status: "offered", startsAt: null, via: null, offerMode: "slots", windowDays: null, title: "Phone screen", googleEventId: null });
    expect(row.offeredAt).toBeInstanceOf(Date);
    expect(await getDb().select().from(interviewSlot)).toHaveLength(3);
    expect((await getDb().select().from(interviewInterviewer)).map((i) => i.userId).sort()).toEqual([row.scheduledBy, pat.id].sort());

    const state = await readFakeState();
    expect(state.calls.filter((c) => c.path.includes("/events"))).toEqual([]);

    const sent = await emails();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: "sam@example.org", subject: "Pick a time for your interview", replyTo: "hm@example.org" });
    expect(sent[0].attachments).toBeUndefined();
    expect(sent[0].text).toMatch(/http:\/\/localhost:3000\/my\/open\/[A-Za-z0-9_-]+/);
    expect(sent[0].text).toContain("Central Time");
    expect(sent[0].text).toContain("CST");
    expect(sent[0].text).not.toContain("pat@example.org");
    const [m] = await getDb().select().from(message);
    expect(m).toMatchObject({ kind: "interview", status: "sent" });
    expect(m.body).toContain("[personal link]");
    expect(m.body).not.toMatch(/\/my\/open\/[A-Za-z0-9_-]{10}/);
    expect((await events("interview.times_offered"))[0].details).toEqual({ applicationId: sam, offerMode: "slots", slotCount: 3, delivered_by: "email" });
  });

  it("I'll send it myself: saves the offer, sends no email, returns the link once, audits delivered_by staff", async () => {
    const { hm, sam } = await world();
    const result = await offerInterview(hm, sam, slotsForm({ deliveredBy: "staff" }));
    expect(result.ok, JSON.stringify(result)).toBe(true);
    await flush();
    if (!result.ok) return;
    expect(result.data.deliveredBy).toBe("staff");
    expect(result.data.link?.url).toMatch(/\/my\/open\/[A-Za-z0-9_-]+/);
    expect((await emails()).filter((m) => m.to === "sam@example.org")).toEqual([]);
    expect(await getDb().select().from(message)).toEqual([]);
    const [row] = await getDb().select().from(interview);
    expect(row).toMatchObject({ status: "offered", offerMode: "slots" });
    const details = (await events("interview.times_offered"))[0].details;
    expect(details).toEqual({ applicationId: sam, offerMode: "slots", slotCount: 3, delivered_by: "staff" });
    expect(JSON.stringify(details)).not.toContain("/my/open");
  });

  it("Any of my open times: saves the window and no slots; needs the connected calendar", async () => {
    const { hm, sam } = await world();
    const result = await offerInterview(hm, sam, slotsForm({ offerMode: "open", slots: [], windowDays: 21 }));
    expect(result.ok, JSON.stringify(result)).toBe(true);
    const [row] = await getDb().select().from(interview);
    expect(row).toMatchObject({ status: "offered", offerMode: "open", windowDays: 21 });
    expect(await getDb().select().from(interviewSlot)).toEqual([]);
    expect((await events("interview.times_offered"))[0].details).toMatchObject({ offerMode: "open", slotCount: 0, windowDays: 21 });

    await getDb().delete(calendarConnection);
    const second = await offerInterview(hm, sam, slotsForm({ offerMode: "open", slots: [], placeKind: "in_person", place: "Hall" }));
    expect(second).toMatchObject({ ok: false, error: { fields: { offerMode: expect.stringContaining("connected calendar") } } });
    expect(await offerInterview(hm, sam, slotsForm({ placeKind: "meet" }))).toMatchObject({ ok: false, error: { fields: { placeKind: expect.any(String) } } });
    expect(await offerInterview(hm, sam, slotsForm({ offerMode: "open", windowDays: 10 }))).toMatchObject({ ok: false });
  });

  it("an interviewer without message.send is refused and recorded; a candidate with no email, a closed application are refused", async () => {
    const { hm, chad, sam, role: r } = await world();
    expect(await offerInterview(chad, sam, slotsForm())).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect((await events("interview.times_offered")).map((e) => e.outcome)).toEqual(["refused"]);
    const noEmail = await addCandidateOk(hm, r.id, { name: "Dana NoEmail", phone: "(616) 555-0101" });
    expect(await offerInterview(hm, noEmail, slotsForm())).toMatchObject({ ok: false, error: { code: "no_email" } });
    await getDb().update(application).set({ outcome: "declined", outcomeReason: "No fit", decidedAt: new Date() }).where(eq(application.id, sam));
    expect(await offerInterview(hm, sam, slotsForm())).toMatchObject({ ok: false, error: { code: "closed" } });
    expect(await getDb().select().from(interview)).toEqual([]);
  });
});

describe("what the candidate sees (E14-REQ-42)", () => {
  it("connected: a slot with a Google busy block is hidden; the others stay", async () => {
    const { hm, sam } = await world();
    const a = startIn(3);
    const b = startIn(4);
    await offer(hm, sam, { slots: [a.toISOString(), b.toISOString()] });
    const token = await tokenFor("sam@example.org");
    await writeFakeState({ ...freshFakeState(), busy: [{ start: a.toISOString(), end: new Date(a.getTime() + 3600_000).toISOString() }] });
    const page = await getPickTimes(token, ctx);
    expect(page.state).toBe("ok");
    if (page.state !== "ok") return;
    expect(page.offers[0].days.flatMap((d) => d.starts)).toEqual([b.toISOString()]);
    expect(page.offers[0]).toMatchObject({ title: "Phone screen", lengthMinutes: 60, offerMode: "slots" });
    // The candidate never sees staff names, addresses or ids beyond the interview's own.
    expect(JSON.stringify(page)).not.toContain("Hana");
    expect(JSON.stringify(page)).not.toContain("@");
  });

  it("not connected: a slot overlapping another Scheduled interview of the same interviewer is hidden", async () => {
    const { hm, sam, kim, hmId } = await world({ connected: false });
    const first = startIn(3, 15);
    const second = new Date(first.getTime() + 30 * 60_000);
    const other = startIn(5);
    await offer(hm, sam, { placeKind: "in_person", place: "Hall", slots: [second.toISOString(), other.toISOString()] });
    // Kim is already Scheduled 15:00-16:00 UTC with the same hiring manager.
    await getDb().insert(interview).values({
      id: "0193a000-0000-7000-8000-0000000000c1",
      applicationId: kim,
      title: "Other",
      status: "scheduled",
      startsAt: first,
      lengthMinutes: 60,
      placeKind: "phone",
      place: "x",
      via: "ics",
      icalUid: "x@y",
      scheduledBy: hmId,
    });
    await getDb().insert(interviewInterviewer).values({ interviewId: "0193a000-0000-7000-8000-0000000000c1", userId: hmId });
    const page = await getPickTimes(await tokenFor("sam@example.org"), ctx);
    if (page.state !== "ok") throw new Error("no page");
    expect(page.offers[0].days.flatMap((d) => d.starts)).toEqual([other.toISOString()]);
  });

  it("a free/busy failure lists every future slot; every slot passed says nothing is left", async () => {
    const { hm, sam } = await world();
    await offer(hm, sam);
    await writeFakeState({ ...freshFakeState(), freeBusyFailures: 5 });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const page = await getPickTimes(await tokenFor("sam@example.org"), ctx);
    if (page.state !== "ok") throw new Error("no page");
    expect(page.offers[0].days.flatMap((d) => d.starts)).toHaveLength(3);
    const later = await getPickTimes(await tokenFor("sam@example.org"), { ip: null, now: new Date(Date.now() + 30 * 86_400_000) });
    if (later.state !== "ok") throw new Error("no page");
    expect(later.offers[0].days).toEqual([]);
  });

  it("Any of my open times: free starts inside working hours, none touching a busy block, within the window; unavailable when not connected", async () => {
    const { hm, sam } = await world();
    await offerInterview(hm, sam, slotsForm({ offerMode: "open", slots: [], windowDays: 7, placeKind: "meet" }));
    await flush();
    const token = await tokenFor("sam@example.org");
    const first = await getPickTimes(token, ctx);
    if (first.state !== "ok") throw new Error("no page");
    const all = first.offers[0].days.flatMap((d) => d.starts);
    expect(all.length).toBeGreaterThan(10);
    const wall = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", hourCycle: "h23", weekday: "short", hour: "2-digit", minute: "2-digit" });
    for (const s of first.offers[0].days.flatMap((d) => d.starts)) {
      const parts = Object.fromEntries(wall.formatToParts(new Date(s)).map((p) => [p.type, p.value]));
      expect(["Sat", "Sun"]).not.toContain(parts.weekday);
      expect(Number(parts.hour)).toBeGreaterThanOrEqual(9);
      expect(Number(parts.hour) * 60 + Number(parts.minute) + 60).toBeLessThanOrEqual(17 * 60);
      expect(new Date(s).getTime()).toBeGreaterThanOrEqual(Date.now() + 24 * 3600_000);
    }
    // Block one start (and the buffer around it).
    const target = new Date(all[Math.floor(all.length / 2)]);
    await writeFakeState({ ...freshFakeState(), busy: [{ start: target.toISOString(), end: new Date(target.getTime() + 3600_000).toISOString() }] });
    const second = await getPickTimes(token, ctx);
    if (second.state !== "ok") throw new Error("no page");
    const left = second.offers[0].days.flatMap((d) => d.starts);
    expect(left).not.toContain(target.toISOString());
    expect(left.length).toBeLessThan(all.length);
    await getDb().delete(calendarConnection);
    const off = await getPickTimes(token, ctx);
    if (off.state !== "ok") throw new Error("no page");
    expect(off.offers[0]).toMatchObject({ unavailable: true, days: [] });
  });

  it("pickableDays: hand-picked starts in the past or touching a busy block are dropped", () => {
    const now = new Date("2027-02-01T15:00:00Z");
    const settings = defaultSchedulingSettings();
    const slots = [new Date("2027-02-01T14:00:00Z"), new Date("2027-02-03T16:00:00Z"), new Date("2027-02-03T19:00:00Z")];
    const days = pickableDays({ offerMode: "slots", windowDays: 14, lengthMinutes: 60, slots }, settings, now, [{ start: new Date("2027-02-03T19:30:00Z"), end: new Date("2027-02-03T20:30:00Z") }]);
    expect(days.flatMap((d) => d.starts.map((s) => s.toISOString()))).toEqual(["2027-02-03T16:00:00.000Z"]);
  });
});
