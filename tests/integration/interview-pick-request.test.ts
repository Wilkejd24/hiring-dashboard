// The candidate requests a time; nothing is booked yet.

import { describe, expect, it } from "vitest";
import { offerInterview } from "@/data/access/interview-offers";
import { confirmWithToken } from "@/data/access/interview-confirm-link";
import { getPickTimes } from "@/data/access/interview-pick-times";
import { noneWork } from "@/data/access/interview-none-work";
import { pickTime as pickTwo } from "@/data/access/interview-pick";
import { listInterviews } from "@/data/access/interviews";
import { message } from "@/data/comms/schema";
import { interview } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { freshFakeState, writeFakeState } from "@/data/platform/google-calendar/fake-state";
import { needsReasons, clearEmails } from "./helpers";
import {
  flush,
  world,
  startIn,
  slotsForm,
  emails,
  events,
  offer,
  ctx,
  pickTime,
  confirm,
  firstOf,
  googleInserts,
  tokenFor2,
  setUpFile,
} from "./interview-pick-setup";

setUpFile();

describe("the candidate requests a time; nothing is booked (E14-REQ-43)", () => {
  it("a request holds the time, makes NO Google event and sends NO email to the candidate; the offering staff member is emailed with a Confirm link", async () => {
    const { hm, pat, sam } = await world();
    const picked = startIn(4);
    const { interviewId } = await offer(hm, sam, { interviewerIds: [pat.id], slots: [startIn(3).toISOString(), picked.toISOString()] });
    const token = await tokenFor2();
    await clearEmails();
    const answer = await pickTime(token, interviewId, picked, ctx);
    expect(answer).toMatchObject({ status: 200, body: { ok: true } });
    await flush();
    const row = await firstOf();
    expect(row).toMatchObject({ status: "requested", startsAt: null, via: null, googleEventId: null });
    expect(row.requestedStartsAt?.toISOString()).toBe(picked.toISOString());
    expect(row.requestedAt).toBeInstanceOf(Date);
    expect(await googleInserts()).toEqual([]);
    expect(await getDb().select().from(message)).toHaveLength(1); // only the earlier offer email
    const all = await emails();
    expect(all.map((m) => m.to).sort()).toEqual(["hm@example.org", "pat@example.org"]);
    const sent = all.filter((m) => m.to === "hm@example.org");
    expect(sent[0]).toMatchObject({ subject: expect.stringMatching(/^Can you make .*\? Sam Rivera for Organist$/) });
    expect(sent[0].text).toMatch(/Confirm: http:\/\/localhost:3000\/interviews\/confirm\/[A-Za-z0-9_.-]+/);
    expect(sent[0].text).toMatch(/See who has answered: http:\/\/localhost:3000\/roles\/.*\/applications\//);
    expect(sent[0].text).not.toContain("sam@example.org");
    expect((sent[0] as unknown as { html: string }).html).toContain(">Confirm</a>");
    const [event] = await events("interview.time_requested");
    expect(event.details).toMatchObject({ interviewId, offerMode: "slots", changed: false, actor: "applicant" });
    // The page says Requested; the card shows it; Needs you lists "Confirm interview time".
    const page = await getPickTimes(token, ctx);
    if (page.state !== "ok") throw new Error("no page");
    expect(page.offers[0].requested).toEqual({ startsAt: picked.toISOString(), backupStartsAt: startIn(3).toISOString(), passed: false });
    const card = await listInterviews(hm, sam, new Date());
    expect(card.items[0]).toMatchObject({ status: "requested", offer: { requested: { passed: false } } });
    expect((await needsReasons(hm)).find((r) => r.applicationId === sam && r.key === "time_requested")).toMatchObject({ label: "Confirm interview time", action: "profile" });
  });

  it("the request holds the slot: another candidate of the same hiring manager can't request it, and the page hides it", async () => {
    const { hm, sam, kim } = await world({ connected: false });
    const picked = startIn(4);
    const slots = [startIn(3).toISOString(), picked.toISOString()];
    const a = await offer(hm, sam, { placeKind: "in_person", place: "Hall", slots });
    const b = await offer(hm, kim, { placeKind: "in_person", place: "Hall", slots });
    expect((await pickTime(await tokenFor2(), a.interviewId, picked, ctx)).status).toBe(200);
    expect(await pickTime(await tokenFor2("kim@example.org"), b.interviewId, picked, ctx)).toMatchObject({ status: 409, body: { error: { code: "taken" } } });
    const kimPage = await getPickTimes(await tokenFor2("kim@example.org"), ctx);
    if (kimPage.state !== "ok") throw new Error("no page");
    expect(kimPage.offers[0].days.flatMap((d) => d.starts)).not.toContain(picked.toISOString());
  });

  it("two candidates request the same time at once: exactly one holds it", async () => {
    const { hm, sam, kim } = await world({ connected: false });
    const picked = startIn(4);
    const slots = [startIn(3).toISOString(), picked.toISOString()];
    const a = await offer(hm, sam, { placeKind: "in_person", place: "Hall", slots });
    const b = await offer(hm, kim, { placeKind: "in_person", place: "Hall", slots });
    const [x, y] = await Promise.all([pickTime(await tokenFor2(), a.interviewId, picked, ctx), pickTime(await tokenFor2("kim@example.org"), b.interviewId, picked, ctx)]);
    expect([x.status, y.status].sort()).toEqual([200, 409]);
    expect((await getDb().select().from(interview)).filter((r) => r.status === "requested")).toHaveLength(1);
  });

  it("the candidate can change the request until it's confirmed; the old confirm link then no longer works", async () => {
    const { hm, sam } = await world();
    const a = startIn(3);
    const b = startIn(4);
    const { interviewId } = await offer(hm, sam, { slots: [a.toISOString(), b.toISOString()] });
    const token = await tokenFor2();
    await pickTime(token, interviewId, a, ctx);
    await flush();
    const firstLink = (await emails()).filter((m) => m.to === "hm@example.org").at(-1)!.text.match(/interviews\/confirm\/([A-Za-z0-9_.-]+)/)![1];
    expect((await pickTime(token, interviewId, b, ctx)).status).toBe(200);
    await flush();
    expect((await firstOf()).requestedStartsAt?.toISOString()).toBe(b.toISOString());
    expect((await events("interview.time_requested")).at(-1)!.details).toMatchObject({ changed: true });
    // The email for the first time is dead; the second one works.
    expect(await confirmWithToken(hm, firstLink)).toMatchObject({ kind: "refused", reason: "gone" });
    const secondLink = (await emails()).filter((m) => m.to === "hm@example.org").at(-1)!.text.match(/interviews\/confirm\/([A-Za-z0-9_.-]+)/)![1];
    expect(await confirmWithToken(hm, secondLink)).toMatchObject({ kind: "confirmed" });
  });

  it("a time that went busy after the page loaded is refused 'That time was just taken'; the interview stays Offered; recorded with the rule", async () => {
    const { hm, sam } = await world();
    const picked = startIn(4);
    const { interviewId } = await offer(hm, sam, { slots: [startIn(3).toISOString(), picked.toISOString()] });
    const token = await tokenFor2();
    await clearEmails();
    await writeFakeState({ ...freshFakeState(), busy: [{ start: picked.toISOString(), end: new Date(picked.getTime() + 3600_000).toISOString() }] });
    const answer = await pickTime(token, interviewId, picked, ctx);
    expect(answer).toMatchObject({ status: 409, body: { ok: false, error: { code: "taken", message: expect.stringContaining("That time was just taken") } } });
    expect(await firstOf()).toMatchObject({ status: "offered", requestedStartsAt: null });
    const [refused] = await events("interview.pick_refused");
    expect(refused).toMatchObject({ outcome: "refused", recordId: sam });
    expect(refused.details).toMatchObject({ rule: "taken", interviewId });
    expect(JSON.stringify(refused.details)).not.toContain(picked.toISOString());
    expect(await emails()).toEqual([]);
  });

  it("a time that isn't offered, a passed time and an interview that's no longer open are refused", async () => {
    const { hm, sam } = await world();
    const a = startIn(3);
    const { interviewId } = await offer(hm, sam, { slots: [a.toISOString(), startIn(4).toISOString()] });
    const token = await tokenFor2();
    expect(await pickTime(token, interviewId, startIn(6), ctx)).toMatchObject({ status: 409, body: { error: { code: "taken" } } });
    expect(await pickTime(token, interviewId, new Date(Date.now() - 3600_000), ctx)).toMatchObject({ status: 409, body: { error: { code: "passed" } } });
    expect((await pickTime(token, interviewId, a, ctx)).status).toBe(200);
    expect((await confirm(hm, interviewId)).ok).toBe(true);
    expect(await pickTime(token, interviewId, a, ctx)).toMatchObject({ status: 409, body: { error: { code: "not_offered" } } });
    expect((await events("interview.pick_refused")).map((e) => (e.details as { rule: string }).rule)).toEqual(["taken", "passed", "not_offered"]);
  });

  it("Any of my open times: only a free start inside the working hours can be requested", async () => {
    const { hm, sam } = await world();
    await offerInterview(hm, sam, slotsForm({ offerMode: "open", slots: [], windowDays: 14 }));
    await flush();
    const { id } = (await getDb().select().from(interview))[0];
    const token = await tokenFor2();
    const page = await getPickTimes(token, ctx);
    if (page.state !== "ok") throw new Error("no page");
    // The backup is a time the page showed too: a day after the first one can be a weekend.
    const [start, backup] = page.offers[0].days.flatMap((d) => d.starts).map((s) => new Date(s));
    expect(await pickTwo(token, id, new Date(start.getTime() - 9 * 3600_000), ctx, backup)).toMatchObject({ status: 409, body: { error: { code: "taken" } } });
    expect((await pickTwo(token, id, start, ctx, backup)).status).toBe(200);
    expect(await firstOf()).toMatchObject({ status: "requested", offerMode: "open" });
  });

  it("another application's interview is a 404 and nothing is saved (INV-8)", async () => {
    const { hm, sam, kim } = await world();
    const picked = startIn(4);
    const { interviewId } = await offer(hm, sam, { slots: [startIn(3).toISOString(), picked.toISOString()] });
    await offer(hm, kim, { slots: [startIn(3).toISOString(), picked.toISOString()] });
    const kimToken = await tokenFor2("kim@example.org");
    expect(await pickTime(kimToken, interviewId, picked, ctx)).toMatchObject({ status: 404 });
    expect(await noneWork(kimToken, interviewId, "x", ctx)).toMatchObject({ status: 404 });
    expect((await getDb().select().from(interview)).filter((r) => r.status !== "offered")).toEqual([]);
    expect(await pickTime("not-a-real-token", interviewId, picked, ctx)).toMatchObject({ status: 403 });
  });
});
