// Epic 24, story 24.3: what each of the four sees, and the words of Who's off.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { saveProgress } from "@/src/access/getting-started";
import { getAddForm } from "@/src/access/time-off-adding";
import { getEveryone } from "@/src/access/time-off-everyone";
import { getAskForm, getMyTimeOff, getTimeOffHome } from "@/src/access/time-off-views";
import { setAfterResponseForTests } from "@/src/http/after-response";
import { barNames } from "@/src/time-off/model";
import { monthWeeks, shortWords } from "@/src/time-off/month";
import { whosOff } from "@/src/time-off/whos-off";
import Home from "@/app/(staff)/(home)/page";
import TimeOffPage from "@/app/(staff)/time-off/page";
import { auditEvents, signIn } from "./helpers";
import { NOW, NOTE, WHY, ask, yes, no, setActive, setUp, makePeople, avery, marlow, robin, indra, otherAdmin, html } from "./time-off-people";

const request = vi.hoisted(() => ({ cookie: "" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: request.cookie }),
  cookies: async () => ({ get: () => undefined, set: () => undefined }),
}));

beforeEach(makePeople);
afterEach(() => setAfterResponseForTests(null));

const off = (who: string, first: string, last = first, more: { part?: "all" | "morning" | "afternoon"; name?: string } = {}) => ({ id: `${who}${first}`, who, name: more.name ?? who, first, last, part: more.part ?? ("all" as const), asked: false });

describe("the words", () => {
  const today = "2027-07-06";

  it("say who is off today and when they are back, then what is coming", () => {
    const found = whosOff([off("Tamsin", "2027-07-05", "2027-07-07"), off("Marlow", "2027-07-09"), off("Della", "2027-07-14", "2027-07-23"), off("Wren", "2027-09-01")], "me", today);
    expect(found.week.map((r) => [r.name, r.line, r.today])).toEqual([["Tamsin", "Back Thursday", true], ["Marlow", "Friday", false]]);
    expect(found.coming.map((r) => r.line)).toEqual(["Wed, July 14 to Fri, July 23"]);
    expect(found.next).toEqual({ name: "Della", from: "2027-07-14" });
  });

  it("count days that follow on as one stretch, over a weekend too", () => {
    const [row] = whosOff([off("Jo", "2027-07-05", "2027-07-09"), off("Jo", "2027-07-12", "2027-07-13")], "me", today).week;
    expect(row!.line).toBe("Back Wed, July 14");
    expect(whosOff([off("Jo", "2027-07-06", "2027-07-06", { part: "morning" })], "me", today).week[0]!.line).toBe("This morning");
  });

  it("leave out the viewer's own, and say so where nobody else is off", () => {
    expect(whosOff([off("me", "2027-07-07")], "me", today)).toMatchObject({ week: [], selfOff: true, next: null });
  });

  it("show a month that starts midweek, and time off over two months and New Year", () => {
    expect(monthWeeks("2027-07")).toEqual(["2027-06-28", "2027-07-05", "2027-07-12", "2027-07-19", "2027-07-26"]);
    expect(monthWeeks("2027-12").at(-1)).toBe("2027-12-27");
    expect(shortWords({ first: "2027-07-30", last: "2027-08-03", part: "all" })).toBe("Jul 30 to Aug 3");
    expect(shortWords({ first: "2027-12-30", last: "2028-01-04", part: "all" })).toBe("Dec 30 to Jan 4");
    expect(shortWords({ first: "2027-05-21", last: "2027-05-21", part: "afternoon" })).toBe("May 21 afternoon");
  });

  it("tell two people with one first name apart", () => {
    const names = barNames([{ who: "1", name: "Sam Orr" }, { who: "2", name: "Sam Pike" }, { who: "3", name: "Jo Finch" }]);
    expect([...names.values()]).toEqual(["Sam O.", "Sam P.", "Jo"]);
  });
});

describe("what each of the four sees", () => {
  // Robin has a yes, Indra waits with a note, and Indra was told no once.
  beforeEach(async () => {
    await setUp();
    unwrapOk(await yes(avery, await ask(robin, "2027-07-07", "2027-07-08", { note: "Robinsnote" })));
    unwrapOk(await no(avery, await ask(indra, "2027-07-19"), WHY));
    await ask(indra, "2027-07-21", "2027-07-22", { note: NOTE });
  });
  const unwrapOk = (r: { ok: boolean }) => expect(r.ok).toBe(true);
  const secrets = (value: unknown) => {
    const text = JSON.stringify(value);
    return ["Quillfeather", "Robinsnote", "2027-07-21", "2027-07-19"].filter((s) => text.includes(s));
  };

  it("staff, and an admin who answers nothing: names and days of a yes, and no more", async () => {
    for (const who of [otherAdmin]) {
      const home = (await getTimeOffHome(who, NOW))!;
      expect(home.off.week.map((r) => r.name)).toEqual(["Robin Hale"]);
      expect(secrets(home)).toEqual([]);
      expect(await getEveryone(who, {}, NOW)).toBeNull();
      expect((await getMyTimeOff(who, null, NOW))!.decides).toBe(false);
      expect(secrets(await getAskForm(who, NOW))).toEqual([]);
      await expect(getAddForm(who, NOW)).rejects.toThrow();
    }
    // Staff: Indra's own are theirs to see; Robin's note is not.
    const own = (await getTimeOffHome(indra, NOW))!;
    expect(own.off.week.map((r) => r.name)).toEqual(["Robin Hale"]);
    expect(JSON.stringify(own)).not.toContain("Robinsnote");
    expect(await getEveryone(indra, {}, NOW)).toBeNull();
    await expect(getAddForm(indra, NOW)).rejects.toThrow();
  });

  it("the approver: everyone, with the note of a request that is theirs to answer, never a no", async () => {
    const all = (await getEveryone(avery, {}, NOW))!;
    expect(all.people.map((p) => p.name)).toEqual(["Indra Moss", "Robin Hale"]);
    expect(all.off.map((o) => [o.name, o.asked])).toEqual([["Robin Hale", false], ["Indra Moss", true]]);
    expect(all.people[0]!.days).toMatchObject([{ first: "2027-07-21", asked: true, note: NOTE }]);
    expect(JSON.stringify(all)).not.toContain("Robinsnote");
    expect(JSON.stringify(all)).not.toContain("2027-07-19");
    expect(JSON.stringify(all)).not.toContain(WHY);
  });

  it("the backup: the calendar and the list, and a note only when the request is theirs", async () => {
    const all = (await getEveryone(marlow, {}, NOW))!;
    expect(all.off.map((o) => o.name)).toEqual(["Robin Hale", "Indra Moss"]);
    expect(JSON.stringify(all)).not.toContain("Quillfeather");
    // The approver is off today: the request is the backup's to answer too.
    const own = await ask(avery, "2027-07-06");
    unwrapOk(await yes(marlow, own));
    expect((await getEveryone(marlow, {}, NOW))!.people.find((p) => p.name === "Indra Moss")!.days[0]!.note).toBe(NOTE);
  });

  it("the pages: Home names who is off; only the approver and backup have everyone's", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: NOW, shouldAdvanceTime: true });
    try {
      await saveProgress(robin, "card");
      await saveProgress(otherAdmin, "card");
      request.cookie = await signIn("other@example.org");
      const home = await html(() => Home());
      expect(home).toContain("Who’s off");
      expect(home).toContain("Robin Hale");
      expect(home).not.toContain("Quillfeather");
      expect(home).not.toContain("All time off");
      const page = await html(() => TimeOffPage({ searchParams: Promise.resolve({}) }));
      expect(page).toContain("My time off");
      expect(page).not.toContain("Robin Hale");
      request.cookie = await signIn("marlow@example.org");
      const everyone = await html(() => TimeOffPage({ searchParams: Promise.resolve({}) }));
      expect(everyone).toContain("Add for someone");
      expect(everyone).toContain("Robin Hale");
      expect(everyone).not.toContain("Quillfeather");
    } finally {
      vi.useRealTimers();
    }
  });

  it("someone deactivated leaves Who's off; their earlier days stay in the list", async () => {
    const later = new Date("2027-07-12T17:00:00Z");
    await setActive(robin, false);
    expect((await getTimeOffHome(otherAdmin, NOW))).toBeNull();
    expect((await getEveryone(avery, {}, later))!.people.find((p) => p.name === "Robin Hale")!.days).toHaveLength(1);
  });

  it("records the reads by id and count", async () => {
    await getEveryone(avery, {}, NOW);
    const event = (await auditEvents()).find((e) => e.action === "time_off.everyone_listed")!;
    expect(event.details).toEqual({ bars: 2, people: 2 });
  });
});
