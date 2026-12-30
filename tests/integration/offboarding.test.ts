// Story 26.4: starting someone's offboarding and what happens on it.

import { beforeEach, describe, expect, it } from "vitest";
import { getOffboarding, listOffboardings, startOffboarding } from "@/data/access/offboarding";
import * as change from "@/data/access/offboarding-change";
import { listPossessions, savePossession } from "@/data/access/possessions";
import { setUserActive } from "@/data/access/users";
import { possessionKinds } from "@/data/offboarding/possession-kinds";
import { STARTER_STEPS } from "@/data/offboarding/starter-steps";
import { resetDatabase } from "./helpers";
import { LAST_DAY, NOW, TODAY, people, start, type People } from "./offboarding-people";

beforeEach(async () => {
  await resetDatabase();
});

const view = async (p: People, runId: string, now = NOW) => (await getOffboarding(p.admin, runId, now))!;
const step = async (p: People, runId: string, title: string) => (await view(p, runId)).tasks.find((t) => t.title === title)!;

describe("starting an offboarding", () => {
  it("copies the whole list with nothing on record, each step with its day and whose it is", async () => {
    const p = await people();
    const runId = await start(p);
    const { tasks } = await view(p, runId);
    expect(tasks.map((t) => t.title)).toEqual(STARTER_STEPS.map((s) => s.title));
    const due = Object.fromEntries(tasks.map((t) => [t.title, t.due]));
    expect(due["Tell payroll"]).toBe("2027-01-07");
    // Moving their files is for the last day, though it is in the first part.
    expect(due["Move their files to the shared drive"]).toBe(LAST_DAY);
    expect(due["Keys and fob"]).toBe(LAST_DAY);
    expect(due["Name off the door"]).toBe("2027-01-21");
    expect(due["Stop passing on their email, and close the account"]).toBe("2027-04-14");
    const whose = Object.fromEntries(tasks.map((t) => [t.title, t.assigneeId]));
    expect(whose["Keys and fob"]).toBe(p.ids.office);
    // Nobody is Tech, the supervisor is whoever runs it, and so is the one who ticks for the person leaving.
    expect(whose["Computer or iPad"]).toBe(p.ids.runner);
    expect(whose["Last receipts and mileage"]).toBe(p.ids.runner);
  });

  it("leaves out steps for things they don't have, and saves the unticking to the record", async () => {
    const p = await people();
    const has = possessionKinds.filter((k) => k !== "charge_card" && k !== "amazon");
    await savePossession(p.admin, p.ids.leaver, { kind: "other", state: "has", label: "Van key" });
    const runId = await start(p, { has });
    const titles = (await view(p, runId)).tasks.map((t) => t.title);
    for (const gone of ["Charge card", "Charge account online", "Amazon"]) expect(titles).not.toContain(gone);
    expect(titles).toContain("Van key");
    expect((await listPossessions(p.admin, p.ids.leaver)).filter((l) => !l.has).map((l) => l.kind).sort()).toEqual(["amazon", "charge_card"]);
  });

  it("is one at a time for a person, two presses at once included, and the last day is not in the past", async () => {
    const p = await people();
    const input = { personId: p.ids.leaver, lastDay: LAST_DAY, runnerId: p.ids.runner, has: possessionKinds };
    const both = await Promise.all([startOffboarding(p.admin, input, NOW), startOffboarding(p.admin, input, NOW)]);
    expect(both.map((r) => r.ok).sort()).toEqual([false, true]);
    expect(await startOffboarding(p.admin, { ...input, personId: p.ids.office, lastDay: "2027-01-03" }, NOW)).toMatchObject({ ok: false, error: { fields: { lastDay: expect.any(String) } } });
    expect((await listOffboardings(p.admin, NOW)).runs).toHaveLength(1);
  });

  it("can start again after they stayed", async () => {
    const p = await people();
    const runId = await start(p);
    expect((await change.endOffboarding(p.runner, runId)).ok).toBe(true);
    expect((await view(p, runId)).finished).toBe(true);
    expect((await change.setOffboardingLastDay(p.admin, runId, "2027-02-01", NOW)).ok).toBe(false);
    await start(p);
    const list = await listOffboardings(p.admin, NOW);
    expect([list.runs.length, list.finished.map((r) => r.id)]).toEqual([1, [runId]]);
  });
});

describe("on an offboarding", () => {
  it("ticking a thing collected takes it off the record, and unticking puts it back", async () => {
    const p = await people();
    await savePossession(p.admin, p.ids.leaver, { kind: "keys", state: "has", note: "2 keys" });
    const runId = await start(p);
    const keys = await step(p, runId, "Keys and fob");
    const have = async () => (await listPossessions(p.admin, p.ids.leaver)).find((l) => l.kind === "keys");
    await change.setOffboardingTick(p.runner, runId, keys.id, true);
    expect(await have()).toMatchObject({ has: false });
    await change.setOffboardingTick(p.runner, runId, keys.id, false);
    expect(await have()).toMatchObject({ has: true, note: "2 keys" });
  });

  it("takes a thing that two steps take back off the record only when both are done", async () => {
    const p = await people();
    await savePossession(p.admin, p.ids.leaver, { kind: "email", state: "has" });
    const runId = await start(p);
    const email = async () => (await listPossessions(p.admin, p.ids.leaver)).find((l) => l.kind === "email")!.has;
    for (const title of ["Email", "Church calendar"]) await change.setOffboardingTick(p.admin, runId, (await step(p, runId, title)).id, true);
    expect(await email()).toBe(true);
    await change.setOffboardingTick(p.admin, runId, (await step(p, runId, "Stop passing on their email, and close the account")).id, true);
    expect(await email()).toBe(false);
  });

  it("takes “They didn't have one” to the record and every step for that thing", async () => {
    const p = await people();
    const runId = await start(p);
    expect((await change.offboardingHadNone(p.runner, runId, (await step(p, runId, "Charge card")).id)).ok).toBe(true);
    expect((await step(p, runId, "Charge account online")).state).toBe("skipped");
    expect((await listPossessions(p.admin, p.ids.leaver)).find((l) => l.kind === "charge_card")).toMatchObject({ has: false });
  });

  it("moves the days of open steps with the last day, and keeps what was done", async () => {
    const p = await people();
    const runId = await start(p);
    const keys = await step(p, runId, "Keys and fob");
    await change.setOffboardingTick(p.admin, runId, keys.id, true);
    expect((await change.setOffboardingLastDay(p.runner, runId, "2027-02-01", NOW)).ok).toBe(true);
    expect(await step(p, runId, "Computer or iPad")).toMatchObject({ due: "2027-02-01", state: "open" });
    expect(await step(p, runId, "Keys and fob")).toMatchObject({ state: "done" });
  });

  it("ticks the portal step by itself, however access was turned off, and unticks it", async () => {
    const p = await people();
    const runId = await start(p);
    const portal = () => step(p, runId, "Staff portal");
    expect((await portal()).state).toBe("open");
    expect((await change.setOffboardingTick(p.admin, runId, (await portal()).id, true)).ok).toBe(false);
    await setUserActive(p.admin, p.ids.leaver, false);
    expect((await portal()).state).toBe("done");
    expect((await view(p, runId)).accessOff?.by).toBe("Ada Admin");
    await setUserActive(p.admin, p.ids.leaver, true);
    expect((await portal()).state).toBe("open");
  });

  it("starts with the portal step ticked for someone whose access is already off", async () => {
    const p = await people();
    await setUserActive(p.admin, p.ids.leaver, false);
    const runId = await start(p, { lastDay: TODAY });
    expect((await step(p, runId, "Staff portal")).state).toBe("done");
  });

  it("adds, changes and marks a step as not needed", async () => {
    const p = await people();
    const runId = await start(p);
    expect((await change.addOffboardingTask(p.runner, runId, "know", { title: "Say thank you", details: "", who: "user", whoUserId: p.ids.manager, takesBack: null })).ok).toBe(true);
    const added = await step(p, runId, "Say thank you");
    expect(added.assigneeId).toBe(p.ids.manager);
    expect((await change.editOffboardingTask(p.runner, runId, added.id, { title: "Say goodbye", details: "", who: "office", whoUserId: null, takesBack: null })).ok).toBe(true);
    expect((await step(p, runId, "Say goodbye")).assigneeId).toBe(p.ids.office);
    const before = (await view(p, runId)).total;
    await change.setOffboardingSkip(p.runner, runId, added.id, true);
    expect((await view(p, runId)).total).toBe(before - 1);
  });
});
