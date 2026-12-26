// Epic 24, story 24.1: choosing who answers, and asking.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { saveProgress } from "@/src/access/getting-started";
import { askForTimeOff, changeAsked, takeBackAsked, type AskInput } from "@/src/access/time-off-asking";
import { getAskForm, getMyTimeOff, getTimeOffHome } from "@/src/access/time-off-views";
import { getTimeOffSetup, saveTimeOffSetup } from "@/src/access/time-off-setup";
import { setAfterResponseForTests } from "@/src/http/after-response";
import { timeOff } from "@/src/time-off/schema";
import Home from "@/app/(staff)/(home)/page";
import MyTimeOffPage from "@/app/(staff)/time-off/page";
import { auditEvents, ownerDb, signIn } from "./helpers";
import { NOW, NOTE, unwrap, input, ask, yes, no, waitingFor, setActive, rowOf, setUp, makePeople, avery, marlow, robin, indra, later, html } from "./time-off-people";

const request = vi.hoisted(() => ({ cookie: "" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: request.cookie }),
  cookies: async () => ({ get: () => undefined, set: () => undefined }),
}));

beforeEach(makePeople);
afterEach(() => setAfterResponseForTests(null));

describe("before it is set up", () => {
  it("nobody can ask, the page isn't there, and Home says nothing of it", async () => {
    expect(await askForTimeOff(robin, input("2027-07-08"), NOW)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await getTimeOffHome(robin, NOW)).toBeNull();
    expect(await getMyTimeOff(robin, null, NOW)).toBeNull();
    await saveProgress(robin, "card");
    request.cookie = await signIn("robin@example.org");
    const home = await html(() => Home());
    expect(home).not.toContain("Time off");
    await expect(MyTimeOffPage({ searchParams: Promise.resolve({}) })).rejects.toMatchObject({ digest: expect.stringContaining("404") });
  });
});

describe("choosing who answers", () => {
  it("is for admins, takes two different people who can sign in, and is logged by id", async () => {
    expect(await saveTimeOffSetup(robin, { approverId: robin.userId, backupId: marlow.userId })).toMatchObject({ ok: false, error: { code: "forbidden" } });
    await expect(getTimeOffSetup(robin)).rejects.toThrow();
    expect(await saveTimeOffSetup(avery, { approverId: avery.userId, backupId: avery.userId })).toMatchObject({ ok: false, error: { fields: { backupId: expect.any(String) } } });
    await setActive(indra, false);
    expect(await saveTimeOffSetup(avery, { approverId: indra.userId, backupId: "x" })).toMatchObject({ ok: false, error: { fields: { approverId: expect.any(String), backupId: expect.any(String) } } });
    await setUp();
    expect(await getTimeOffSetup(avery, NOW)).toMatchObject({ approver: { name: "Avery Lane", active: true }, backup: { name: "Marlow Finch" } });
    expect((await auditEvents()).find((e) => e.action === "time_off_setup.saved" && e.outcome === "allowed")!.details).toEqual({ approverId: avery.userId, backupId: marlow.userId });
  });

  it("moves what waits to whoever is chosen next, and away from the one before", async () => {
    await setUp();
    const r = await ask(robin, "2027-07-08");
    unwrap(await saveTimeOffSetup(avery, { approverId: indra.userId, backupId: marlow.userId }));
    expect(await waitingFor(avery)).toEqual([]);
    expect((await waitingFor(indra)).map((x) => x.id)).toEqual([r.id]);
    expect((await rowOf(r.id))!.askedOf).toBe(indra.userId);
  });
});

describe("asking", () => {
  beforeEach(setUp);

  it("goes to the approver, and is one's own to see, change and take back", async () => {
    const sent = await ask(robin, "2027-07-12", "2027-07-16", { note: NOTE });
    expect(sent.to).toBe("Avery");
    const [mine] = (await getMyTimeOff(robin, null, NOW))!.coming;
    expect(mine).toMatchObject({ first: "2027-07-12", last: "2027-07-16", state: "asked", note: NOTE, line: "Waiting for Avery" });
    const changed = unwrap(await changeAsked(robin, sent.id, sent.stamp, input("2027-07-13"), NOW));
    // As they saw it before: an answer to the old days is refused.
    expect(await yes(avery, sent)).toMatchObject({ ok: false, error: { code: "conflict" } });
    expect(await takeBackAsked(robin, sent.id, sent.stamp)).toMatchObject({ ok: false, error: { code: "conflict" } });
    unwrap(await takeBackAsked(robin, sent.id, changed.stamp));
    expect((await getMyTimeOff(robin, null, NOW))!.coming).toEqual([]);
  });

  it("in December, next January's yes is among what comes up, and under its own year", async () => {
    const december = new Date("2027-12-20T17:00:00Z");
    const r = unwrap(await askForTimeOff(robin, input("2028-01-10"), december));
    unwrap(await yes(avery, r, december));
    expect((await getMyTimeOff(robin, null, december))!.coming.map((x) => x.id)).toEqual([r.id]);
    expect((await getMyTimeOff(robin, "2028", december))!.coming.map((x) => x.id)).toEqual([r.id]);
    expect((await getMyTimeOff(robin, "2026", december))!.coming).toEqual([]);
  });

  it("refuses days that make no sense, in plain words", async () => {
    const problem = async (i: AskInput) => {
      const r = await askForTimeOff(robin, i, NOW);
      return r.ok ? null : r.error.fields?.days;
    };
    expect(await problem(input("2027-07-16", "2027-07-12"))).toBe("The last day is before the first.");
    expect(await problem(input("2027-07-05"))).toBe("Choose today or later days.");
    expect(await problem(input("2028-08-01"))).toBe("Choose days within a year from now.");
    expect(await problem(input("2027-02-30"))).toBe("Choose your days.");
    await ask(robin, "2027-07-12", "2027-07-16");
    expect(await problem(input("2027-07-16", "2027-07-20"))).toBe("You already asked for July 12 to 16.");
    await ask(robin, "2027-07-08", "2027-07-08", { part: "morning" });
    expect(await problem(input("2027-07-08", "2027-07-08", { part: "afternoon" }))).toBeNull();
  });

  it("uses the church's day, not the server's", async () => {
    // Already July 7 in UTC, still the evening of July 6 at the church.
    expect((await askForTimeOff(robin, input("2027-07-06"), new Date("2027-07-07T03:00:00Z"))).ok).toBe(true);
  });

  it("two sends at once leave one request", async () => {
    const both = await Promise.all([askForTimeOff(robin, input("2027-07-08"), NOW), askForTimeOff(robin, input("2027-07-08"), NOW)]);
    expect(both.map((r) => r.ok).sort()).toEqual([false, true]);
    expect(await ownerDb().$count(timeOff)).toBe(1);
  });

  it("the database keeps the days in order, and half a day to one day", async () => {
    const add = (first: string, last: string, part: string) =>
      ownerDb().execute(sql`insert into time_off (id, person_id, first_day, last_day, part) values (gen_random_uuid(), ${robin.userId}, ${first}, ${last}, ${part})`);
    await expect(add("2027-07-09", "2027-07-08", "all")).rejects.toThrow();
    await expect(add("2027-07-08", "2027-07-09", "morning")).rejects.toThrow();
  });

  it("the sheet lists others' days, never their notes", async () => {
    const r = await ask(indra, "2027-07-14", "2027-07-15", { note: NOTE });
    // Only asked for: nobody else's business yet.
    expect((await getAskForm(robin, NOW)).others).toEqual([]);
    unwrap(await yes(avery, r));
    const form = await getAskForm(robin, NOW);
    expect(form.others).toMatchObject([{ name: "Indra Moss", first: "2027-07-14", asked: false }]);
    expect(form.readers).toBe("Only Avery sees it, or Marlow while Avery is off.");
    expect(JSON.stringify(form)).not.toContain("Quillfeather");
  });
});
