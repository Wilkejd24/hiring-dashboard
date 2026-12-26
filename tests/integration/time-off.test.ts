// Epic 24, stories 24.1 and 24.2: asking for time off and answering. Every person, day and note is made up.
import { renderToReadableStream } from "react-dom/server.edge";
import { eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { UserActor } from "@/src/access";
import { getLeaving } from "@/src/access/leaving";
import { saveProgress } from "@/src/access/getting-started";
import { answerTimeOff, askForTimeOff, changeAsked, countTimeOffForMenu, getAskForm, getMyTimeOff, getTimeOffHome, getTimeOffSetup, markTimeOffSeen, saveTimeOffSetup, takeBackAsked, undoYes, type AskInput } from "@/src/access/time-off";
import { user } from "@/src/core/schema";
import { setAfterResponseForTests, type AfterResponseTask } from "@/src/http/after-response";
import * as email from "@/src/platform/email";
import { answerers, daysWords, meets, overlapWords, readersWords, waitingWords, weeksToShow, type Days, type Deciders, type Off } from "@/src/time-off/model";
import { timeOff } from "@/src/time-off/schema";
import Home from "@/app/(staff)/(home)/page";
import MyTimeOffPage from "@/app/(staff)/time-off/page";
import { GET as menuCounts } from "@/app/api/menu-counts/route";
import { actorFor, addUser, auditEvents, clearEmails, ownerDb, readEmails, resetDatabase, signIn } from "./helpers";

const request = vi.hoisted(() => ({ cookie: "" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: request.cookie }),
  cookies: async () => ({ get: () => undefined, set: () => undefined }),
}));

/** A Tuesday, noon at the church. */
const NOW = new Date("2027-07-06T17:00:00Z");
const NOTE = "My sister Quillfeather is visiting";
const WHY = "Three of us would be out, Quillfeather";

let avery: UserActor, marlow: UserActor, robin: UserActor, indra: UserActor, otherAdmin: UserActor;
let later: AfterResponseTask[] = [];

const unwrap = <T>(r: { ok: true; data: T } | { ok: false; error: { message: string; fields?: Record<string, string> } }): T => {
  if (!r.ok) throw new Error(`${r.error.message} ${JSON.stringify(r.error.fields ?? {})}`);
  return r.data;
};
const input = (first: string, last = first, more: Partial<AskInput> = {}): AskInput => ({ first, last, part: "all", note: "", ...more });
const ask = async (who: UserActor, first: string, last = first, more: Partial<AskInput> = {}) => unwrap(await askForTimeOff(who, input(first, last, more), NOW));
const yes = async (who: UserActor, r: { id: string; stamp: string }, now = NOW) => answerTimeOff(who, r.id, r.stamp, { yes: true }, now);
const no = async (who: UserActor, r: { id: string; stamp: string }, reason = WHY) => answerTimeOff(who, r.id, r.stamp, { yes: false, reason }, NOW);
const waitingFor = async (who: UserActor, now = NOW) => (await getTimeOffHome(who, now))?.toAnswer ?? [];
const setActive = (who: UserActor, active: boolean) => ownerDb().update(user).set({ active }).where(eq(user.id, who.userId));
const rowOf = async (id: string) => (await ownerDb().select().from(timeOff).where(eq(timeOff.id, id)))[0];
const runLater = async () => {
  for (const task of later.splice(0)) await task();
};

beforeEach(async () => {
  await resetDatabase();
  await clearEmails();
  later = [];
  setAfterResponseForTests((task) => void later.push(task));
  avery = actorFor(await addUser({ email: "avery@example.org", name: "Avery Lane", appRole: "admin" }));
  marlow = actorFor(await addUser({ email: "marlow@example.org", name: "Marlow Finch", appRole: "staff" }));
  robin = actorFor(await addUser({ email: "robin@example.org", name: "Robin Hale", appRole: "staff" }));
  indra = actorFor(await addUser({ email: "indra@example.org", name: "Indra Moss", appRole: "staff" }));
  otherAdmin = actorFor(await addUser({ email: "other@example.org", name: "Otto Admin", appRole: "admin" }));
});
afterEach(() => setAfterResponseForTests(null));
const setUp = async () => unwrap(await saveTimeOffSetup(otherAdmin, { approverId: avery.userId, backupId: marlow.userId }));

describe("words and days", () => {
  const d = (first: string, last = first, part: Days["part"] = "all"): Days => ({ first, last, part });
  const off = (name: string, days: Days, asked = false): Off => ({ ...days, id: name, who: name, name, asked });
  const person = (id: string, name: string, active = true) => ({ id, name, active });
  const deciders = (more: Partial<Deciders> = {}): Deciders => ({ approver: person("a", "Avery Lane"), backup: person("m", "Marlow Finch"), approverOff: false, ...more });

  it("a morning and an afternoon do not meet; anything else on the same day does", () => {
    expect(meets(d("2027-07-08", "2027-07-08", "morning"), d("2027-07-08", "2027-07-08", "afternoon"))).toBe(false);
    expect(meets(d("2027-07-08", "2027-07-08", "morning"), d("2027-07-08", "2027-07-08", "morning"))).toBe(true);
    expect(meets(d("2027-07-08", "2027-07-08", "morning"), d("2027-07-05", "2027-07-09"))).toBe(true);
    expect(meets(d("2027-07-08"), d("2027-07-09"))).toBe(false);
  });

  it("says days the way people do", () => {
    const today = "2027-07-06";
    expect(daysWords(d("2027-07-12", "2027-07-16"), today)).toBe("July 12 to 16");
    expect(daysWords(d("2027-07-30", "2027-08-03"), today)).toBe("July 30 to August 3");
    expect(daysWords(d("2027-07-08", "2027-07-08", "morning"), today)).toBe("Thursday, July 8, morning");
    expect(daysWords(d("2027-12-30", "2028-01-03"), today)).toBe("December 30 to January 3, 2028");
    expect(daysWords(d("2028-01-03", "2028-01-05"), today)).toBe("January 3 to 5, 2028");
  });

  it("says who else is off, and only for whom it is a yes", () => {
    const week = d("2027-07-12", "2027-07-16");
    const others = [off("Della Reyes", d("2027-07-14", "2027-07-23")), off("Jonah Pike", d("2027-07-14", "2027-07-16"))];
    expect(overlapWords(week, others)).toBe("2 others are off, Wednesday to Friday");
    expect(overlapWords(week, others.slice(0, 1))).toBe("Della is off, Wednesday to Friday");
    expect(overlapWords(week, [off("Indra Moss", d("2027-07-13"), true)])).toBeNull();
    expect(overlapWords(d("2027-07-08", "2027-07-20"), others)).toBe("2 others are off, Jul 14 to Jul 20");
    expect(weeksToShow(d("2027-07-05", "2027-07-30"), others)).toEqual(["2027-07-12", "2027-07-19"]);
  });

  it("names who answers and who can read the note", () => {
    const names = (id: string, x: Deciders) => answerers(id, x).map((p) => p.id);
    expect(names("r", deciders())).toEqual(["a"]);
    expect(names("a", deciders())).toEqual(["m"]);
    expect(names("m", deciders())).toEqual(["a"]);
    expect(names("r", deciders({ approverOff: true }))).toEqual(["m", "a"]);
    expect(names("m", deciders({ approverOff: true }))).toEqual(["a"]);
    const noAvery = deciders({ approver: person("a", "Avery Lane", false) });
    expect(names("r", noAvery)).toEqual(["m"]);
    expect(names("m", noAvery)).toEqual([]);
    expect(names("r", deciders({ approver: person("a", "Avery Lane", false), backup: person("m", "Marlow Finch", false) }))).toEqual([]);
    expect(names("r", deciders({ approverOff: true, backup: person("m", "Marlow Finch", false) }))).toEqual(["a"]);
    expect(waitingWords("r", deciders())).toBe("Waiting for Avery");
    expect(waitingWords("r", deciders({ approverOff: true }))).toBe("Waiting for Marlow while Avery is off");
    expect(waitingWords("m", deciders({ approverOff: true }))).toBe("Waiting for Avery");
    expect(readersWords("r", deciders())).toBe("Only Avery sees it, or Marlow while Avery is off.");
    expect(readersWords("a", deciders())).toBe("Only Marlow sees it.");
    expect(readersWords("m", deciders())).toBe("Only Avery sees it.");
    expect(readersWords("r", noAvery)).toBe("Only Marlow sees it.");
  });
});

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

const html = async (page: () => Promise<React.ReactNode>) => {
  const stream = await renderToReadableStream(await page());
  await stream.allReady;
  return (await new Response(stream).text()).replaceAll("<!-- -->", "");
};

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

describe("answering", () => {
  beforeEach(setUp);

  it("another person's request isn't there, for an admin who does not approve too", async () => {
    const r = await ask(robin, "2027-07-12", "2027-07-16", { note: NOTE });
    for (const who of [otherAdmin, marlow, indra]) {
      expect(await getTimeOffHome(who, NOW)).toBeNull();
      const there = await yes(who, r);
      expect(there).toMatchObject({ ok: false, error: { code: "not_found" } });
      expect(await yes(who, { id: "0193e0a0-0000-7000-8000-0000000000a4", stamp: r.stamp })).toEqual(there);
      expect(await takeBackAsked(who, r.id, r.stamp)).toMatchObject({ ok: false, error: { code: "not_found" } });
      expect(await markTimeOffSeen(who, r.id, r.stamp)).toMatchObject({ ok: false, error: { code: "not_found" } });
      expect(await countTimeOffForMenu(who, NOW)).toBe(0);
    }
    expect((await waitingFor(avery))[0]).toMatchObject({ name: "Robin Hale", note: NOTE });
  });

  it("nobody answers their own: the approver's goes to the backup, the backup's to the approver", async () => {
    const a = await ask(avery, "2027-07-20");
    const m = await ask(marlow, "2027-07-21");
    expect([a.to, m.to]).toEqual(["Marlow", "Avery"]);
    expect(await yes(avery, a)).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await yes(marlow, m)).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect((await yes(marlow, a)).ok).toBe(true);
    expect((await yes(avery, m)).ok).toBe(true);
  });

  it("the person sees the answer until they put it away; a no needs its line", async () => {
    const r = await ask(robin, "2027-07-12", "2027-07-16");
    expect(await no(avery, r, "  ")).toMatchObject({ ok: false, error: { fields: { reason: expect.any(String) } } });
    const said = unwrap(await no(avery, r));
    const [news] = (await getTimeOffHome(robin, NOW))!.news;
    expect(news).toMatchObject({ state: "no", reason: WHY, by: "Avery", unseen: true });
    expect(await undoYes(avery, r.id, said.stamp, NOW)).toMatchObject({ ok: false });
    unwrap(await markTimeOffSeen(robin, r.id, news!.stamp));
    expect(await getTimeOffHome(robin, NOW)).toBeNull();
    // The days are free to ask for again.
    expect((await askForTimeOff(robin, input("2027-07-12"), NOW)).ok).toBe(true);
  });

  it("two answers at once: the first counts, the second is told", async () => {
    // Avery is off today, so both may answer.
    unwrap(await yes(marlow, await ask(avery, "2027-07-06")));
    const r = await ask(robin, "2027-07-12");
    const both = await Promise.all([yes(avery, r), no(marlow, r)]);
    expect(both.filter((x) => x.ok)).toHaveLength(1);
    expect(both.find((x) => !x.ok)).toMatchObject({ error: { code: "conflict", message: "Someone has already answered this. Reload the page." } });
  });

  it("an answer and a taking back at once are settled one after the other", async () => {
    for (let i = 0; i < 5; i++) {
      const r = await ask(robin, `2027-08-0${i + 1}`);
      const [answer, back] = await Promise.all([yes(avery, r), takeBackAsked(robin, r.id, r.stamp)]);
      expect([answer.ok, back.ok].filter(Boolean)).toHaveLength(1);
      expect((await rowOf(r.id))?.state).toBe(answer.ok ? "yes" : undefined);
    }
  });

  it("the backup steps in for a whole day off, one already sent too, and steps out again; half a day changes nothing", async () => {
    const r = await ask(robin, "2027-07-12", "2027-07-12", { note: NOTE });
    unwrap(await yes(marlow, await ask(avery, "2027-07-06", "2027-07-06", { part: "morning" })));
    expect(await waitingFor(marlow)).toEqual([]);
    unwrap(await yes(marlow, await ask(avery, "2027-07-07")));
    const wednesday = new Date("2027-07-07T17:00:00Z");
    const thursday = new Date("2027-07-08T17:00:00Z");
    expect((await waitingFor(marlow, wednesday)).map((x) => x.note)).toEqual([NOTE]);
    expect(await countTimeOffForMenu(marlow, wednesday)).toBe(1);
    expect((await getMyTimeOff(robin, null, wednesday))!.coming[0]!.line).toBe("Waiting for Marlow while Avery is off");
    // The approver may still answer from home.
    expect((await waitingFor(avery, wednesday)).map((x) => x.id)).toEqual([r.id]);
    expect(await waitingFor(marlow, thursday)).toEqual([]);
    expect(await yes(marlow, r, thursday)).toMatchObject({ ok: false, error: { code: "not_found" } });
  });

  it("with the approver or both deactivated nothing is lost, and an admin is told", async () => {
    const r = await ask(robin, "2027-07-12");
    await setActive(avery, false);
    expect((await waitingFor(marlow)).map((x) => x.id)).toEqual([r.id]);
    expect(await getTimeOffSetup(otherAdmin, NOW)).toMatchObject({ approver: { active: false } });
    expect((await getLeaving(otherAdmin, avery.userId, NOW))!.timeOff).toEqual({ job: "approver", waiting: 0 });
    await setActive(marlow, false);
    expect((await getMyTimeOff(robin, null, NOW))!.coming[0]!.line).toBe("Waiting until someone is chosen to answer");
    expect((await askForTimeOff(robin, input("2027-07-20"), NOW))).toMatchObject({ ok: true, data: { to: null } });
    unwrap(await saveTimeOffSetup(otherAdmin, { approverId: indra.userId, backupId: otherAdmin.userId }));
    expect(await waitingFor(indra)).toHaveLength(2);
  });

  it("a deactivated person's request is out of the way, and back if they are", async () => {
    await ask(robin, "2027-07-12");
    await setActive(robin, false);
    expect(await getTimeOffHome(avery, NOW)).toBeNull();
    expect(await countTimeOffForMenu(avery, NOW)).toBe(0);
    expect((await getAskForm(indra, NOW)).others).toEqual([]);
    expect((await getLeaving(otherAdmin, robin.userId, NOW))!.timeOff).toEqual({ job: null, waiting: 1 });
    await setActive(robin, true);
    expect(await waitingFor(avery)).toHaveLength(1);
  });

  it("Undo is for whoever said yes, once, and for a few minutes", async () => {
    const r = await ask(robin, "2027-07-12");
    const said = unwrap(await yes(avery, r));
    expect(await undoYes(marlow, r.id, said.stamp)).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await undoYes(avery, r.id, said.stamp, new Date(Date.now() + 6 * 60_000))).toMatchObject({ ok: false, error: { code: "conflict" } });
    const undone = unwrap(await undoYes(avery, r.id, said.stamp, new Date()));
    expect(await undoYes(avery, r.id, said.stamp, new Date())).toMatchObject({ ok: false });
    expect(await rowOf(r.id)).toMatchObject({ state: "asked", answeredBy: null });
    expect((await yes(avery, undone)).ok).toBe(true);
  });
});

describe("the two emails", () => {
  beforeEach(setUp);

  it("one for a request and one for an answer, with no days, note or reason", async () => {
    const r = await ask(robin, "2027-07-12", "2027-07-16", { note: NOTE });
    await runLater();
    unwrap(await no(avery, r));
    await runLater();
    const emails = await readEmails();
    expect(emails.map((e) => [e.to, e.subject])).toEqual([
      ["avery@example.org", "You have a time off request"],
      ["robin@example.org", "You have an answer about your time off"],
    ]);
    expect(JSON.stringify(emails)).not.toMatch(/Quillfeather|July|2027-07|Three of us/);
  });

  it("goes to the backup while the approver is off, and nowhere when it was taken back first", async () => {
    unwrap(await yes(marlow, await ask(avery, "2027-07-06")));
    later = [];
    const { sendRequestEmail } = await import("@/src/access/time-off-email");
    const r = await ask(robin, "2027-07-12");
    await sendRequestEmail(r.id, NOW);
    expect((await readEmails()).map((e) => e.to)).toEqual(["marlow@example.org"]);
    const gone = await ask(robin, "2027-07-13");
    unwrap(await takeBackAsked(robin, gone.id, gone.stamp));
    await sendRequestEmail(gone.id, NOW);
    expect(await readEmails()).toHaveLength(1);
  });

  it("after an Undo the same yes is not emailed again, and a no is", async () => {
    const r = await ask(robin, "2027-07-12");
    later = [];
    const undo = async (a: { id: string; stamp: string }) => unwrap(await undoYes(avery, a.id, a.stamp, new Date()));
    const first = unwrap(await yes(avery, r));
    await runLater();
    const again = unwrap(await yes(avery, await undo(first)));
    await runLater();
    expect(await readEmails()).toHaveLength(1);
    unwrap(await no(avery, await undo(again)));
    await runLater();
    expect(await readEmails()).toHaveLength(2);
    // Undone before the email went: nothing is sent until there is an answer, and then it is.
    const other = await ask(indra, "2027-07-12");
    later = [];
    const back = await undo(unwrap(await yes(avery, other)));
    await runLater();
    expect(await readEmails()).toHaveLength(2);
    unwrap(await yes(avery, back));
    await runLater();
    expect(await readEmails()).toHaveLength(3);
  });

  it("a yes to days changed after an Undo is a new answer, and is emailed", async () => {
    const keys = vi.spyOn(email, "sendEmail");
    const r = await ask(robin, "2027-07-12");
    const first = unwrap(await yes(avery, r));
    await runLater();
    const undone = unwrap(await undoYes(avery, r.id, first.stamp, new Date()));
    const changed = unwrap(await changeAsked(robin, r.id, undone.stamp, input("2027-07-19"), NOW));
    unwrap(await yes(avery, changed));
    await runLater();
    expect((await readEmails()).filter((e) => e.to === "robin@example.org")).toHaveLength(2);
    // The mail service drops a second email with a key it has seen.
    const sent = keys.mock.calls.map(([m]) => m.idempotencyKey);
    expect(new Set(sent).size).toBe(sent.length);
    keys.mockRestore();
  });

  it("no log line holds a note, a reason, a day or an address", async () => {
    const r = await ask(robin, "2027-07-12", "2027-07-16", { note: NOTE });
    await runLater();
    await waitingFor(avery);
    unwrap(await no(avery, r));
    await runLater();
    await getMyTimeOff(robin, null, NOW);
    const lines = (await auditEvents()).filter((e) => e.action.startsWith("time_off"));
    expect(lines.map((e) => e.action)).toEqual(expect.arrayContaining(["time_off.asked", "time_off.said_no", "time_off_email.request", "time_off_email.answer", "time_off.home_listed"]));
    expect(JSON.stringify(lines)).not.toMatch(/Quillfeather|2027-07-1|Three of us|@/);
  });
});

describe("on the pages", () => {
  beforeEach(setUp);
  afterEach(() => void vi.useRealTimers());

  it("Home shows the request to the approver, the wait to the person, and the number is in the menu", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: NOW, shouldAdvanceTime: true });
    for (const who of [avery, robin]) await saveProgress(who, "card");
    await ask(robin, "2027-07-12", "2027-07-16", { note: NOTE });
    request.cookie = await signIn("avery@example.org");
    const home = await html(() => Home());
    expect(home).toContain("Robin Hale asks for July 12 to 16");
    expect(home).toContain(NOTE);
    expect(home).toContain("Nobody else is off");
    expect(home).not.toContain("All time off");
    expect(await (await menuCounts()).json()).toMatchObject({ home: 1 });
    request.cookie = await signIn("robin@example.org");
    const own = await html(() => Home());
    expect(own).toContain("You asked for July 12 to 16");
    expect(own).toContain("Waiting for Avery");
    expect(own).not.toContain(" asks for ");
    expect(await (await menuCounts()).json()).not.toHaveProperty("home");
    expect(await html(() => MyTimeOffPage({ searchParams: Promise.resolve({}) }))).toContain("Mon, July 12 to Fri, July 16");
  });
});
