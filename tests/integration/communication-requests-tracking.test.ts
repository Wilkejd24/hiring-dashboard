// The menu number, things to make, the one list and deadlines.

import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { AccessRefusedError } from "@/data/access";
import { changeRequest } from "@/data/access/communications-asking";
import { countRequestsForMenu, getAskForm, listUnseenAnswers, markAnswersSeen } from "@/data/access/communications-requests";
import { listWaitingRequests } from "@/data/access/communications-waiting";
import { getRequest, listAllJobs, listDoneThisMonth, listMyJobs, setJobDone } from "@/data/access/communications-answers";
import { askTheAsker, writeBack } from "@/data/access/communications-talk";
import { getDeadlines, saveDeadlines } from "@/data/access/communications-settings";
import { DEFAULT_DEADLINES, type Deadlines } from "@/data/communications/deadlines";
import type { RequestInput } from "@/data/communications/model";
import { auditEvents, ownerDb } from "./helpers";
import { NOW, lead, sam, riley, open, TELL, ALL, ask, sent, own, put, failed, setUpFile } from "./communication-requests-setup";

setUpFile();

describe("the number in the menu", () => {
  /** Each person's number: waiting for their answer, and their own news. */
  const numbers = async () => Promise.all([lead, sam, riley].map((who) => countRequestsForMenu(who)));
  it("counts whose turn it is, for whoever answers and for the asker, and nobody else", async () => {
    expect(await numbers()).toEqual([0, 0, 0]);
    const id = await sent();
    expect(await numbers()).toEqual([1, 0, 0]);
    expect(await askTheAsker(lead, id, (await own(id)).stamp, "What time?")).toMatchObject({ ok: true });
    expect(await numbers()).toEqual([0, 1, 0]);
    expect(await writeBack(sam, id, (await own(id)).stamp, "At five")).toMatchObject({ ok: true });
    expect(await numbers()).toEqual([1, 0, 0]);
    await put(id);
    expect(await numbers()).toEqual([0, 1, 0]);
    await markAnswersSeen(sam, await listUnseenAnswers(sam));
    expect(await numbers()).toEqual([0, 0, 0]);
  });

  it("counts a request once, where it is both one's own news and ours to answer", async () => {
    const mine = await sent(lead, { what: "Lead's own" });
    expect(await askTheAsker(lead, mine, (await own(mine, lead)).stamp, "What time?")).toMatchObject({ ok: true });
    expect(await countRequestsForMenu(lead)).toBe((await listUnseenAnswers(lead)).length);
    await sent();
    expect(await countRequestsForMenu(lead)).toBe((await listUnseenAnswers(lead)).length + 1);
  });

  it("agrees with the lists it stands for, and is refused while closed", async () => {
    await sent();
    await sent(lead, { what: "Lead's own" });
    const waiting = (await listWaitingRequests(lead, NOW)).requests.filter((r) => r.turn !== "asker");
    expect(await countRequestsForMenu(lead)).toBe(waiting.length);
    await open("admins");
    await expect(countRequestsForMenu(sam)).rejects.toBeInstanceOf(AccessRefusedError);
  });
});

describe("things to make", () => {
  it("go to a person, who alone with the lead marks them done, and the asker gets the link", async () => {
    const id = await sent(sam, { answers: ALL });
    await put(id, { jobs: [{ kind: "design", ownerId: lead.userId, dueOn: "2027-02-08" }, { kind: "signup", ownerId: riley.userId, dueOn: "2027-02-10" }] });
    await markAnswersSeen(sam, await listUnseenAnswers(sam));
    expect((await listAllJobs(lead, NOW)).jobs.map((j) => [j.kind, j.owner])).toEqual([["design", "Avery Stone"], ["signup", "Riley Fox"]]);
    await expect(listAllJobs(riley, NOW)).rejects.toBeInstanceOf(AccessRefusedError);
    const [job] = (await listMyJobs(riley, NOW)).jobs;
    expect(job).toMatchObject({ kind: "signup", what: "Trunk or Treat", dueOn: "2027-02-10" });
    const link = "https://signup.example.org/treat";
    expect(await setJobDone(sam, job!.id, { done: true, link }, NOW)).toMatchObject(failed("not_found"));
    expect(await setJobDone(riley, job!.id, { done: true, link: "" }, NOW)).toMatchObject({ error: { fields: { link: expect.any(String) } } });
    expect(await setJobDone(riley, job!.id, { done: true, link: "javascript:alert(1)" }, NOW)).toMatchObject({ error: { fields: { link: expect.any(String) } } });
    expect(await setJobDone(riley, job!.id, { done: true, link }, NOW)).toMatchObject({ ok: true });
    expect((await listMyJobs(riley, NOW)).jobs).toEqual([]);
    expect(await listUnseenAnswers(sam)).toHaveLength(1);
    expect((await getRequest(sam, id, NOW))!.jobs.find((j) => j.kind === "signup")).toMatchObject({ link, doneOn: "2026-12-24" });
    expect(await setJobDone(lead, job!.id, { done: false, link: "" }, NOW)).toMatchObject({ ok: true });
    expect((await listMyJobs(riley, NOW)).jobs).toHaveLength(1);
  });
});

describe("one list (story 22.8)", () => {
  it("tells the asker what is being made and when it starts going out, and whoever answers what was finished this month", async () => {
    const bare = await sent(sam, { what: "Coffee hour" });
    expect(await own(bare)).toMatchObject({ jobs: [], firstOut: null, draft: false });
    const id = await sent(sam, { answers: ALL });
    await put(id, { jobs: [{ kind: "design", ownerId: lead.userId, dueOn: "" }, { kind: "signup", ownerId: riley.userId, dueOn: "2027-01-29" }] });
    const days = (await getRequest(sam, id, NOW))!.places.flatMap((p) => p.days).sort();
    expect(days.length).toBeGreaterThan(1);
    expect(await own(id)).toMatchObject({ jobs: [{ kind: "design", doneOn: null }, { kind: "signup", dueOn: "2027-01-29", doneOn: null }], firstOut: days[0] });

    expect(await listDoneThisMonth(lead, NOW)).toEqual([]);
    const [job] = (await listMyJobs(riley, NOW)).jobs;
    expect(await setJobDone(riley, job!.id, { done: true, link: "https://signup.example.org/x" }, NOW)).toMatchObject({ ok: true });
    expect(await listDoneThisMonth(lead, NOW)).toEqual([{ id: job!.id, requestId: id, what: "Trunk or Treat", name: "Sign-up", owner: "Riley Fox", doneOn: "2026-12-24" }]);
    expect(await listDoneThisMonth(lead, new Date("2027-01-02T18:00:00Z"))).toEqual([]);
    await expect(listDoneThisMonth(riley, NOW)).rejects.toBeInstanceOf(AccessRefusedError);
  });
});

describe("deadlines (story 22.12)", () => {
  const CHANGED_ONES: Deadlines = { weeks: { ...DEFAULT_DEADLINES.weeks, tell: 4 }, seasons: { ...DEFAULT_DEADLINES.seasons, easter: false }, answerDays: 5 };
  // Three weeks ahead: enough for one week, not for four.
  const SOON: Partial<RequestInput> = { answers: { ...TELL, text: { ...TELL.text, tellFrom: "2027-01-14" } } };
  const waiting = async (id: string) => (await listWaitingRequests(lead, NOW)).requests.find((r) => r.id === id)!;

  it("start as they were, are changed by whoever manages, and are logged", async () => {
    expect(await getDeadlines(lead)).toEqual(DEFAULT_DEADLINES);
    await expect(getDeadlines(sam)).rejects.toBeInstanceOf(AccessRefusedError);
    expect(await saveDeadlines(sam, CHANGED_ONES)).toMatchObject(failed("forbidden"));
    for (const bad of [null, {}, { ...CHANGED_ONES, answerDays: 0 }, { ...CHANGED_ONES, weeks: { ...CHANGED_ONES.weeks, tell: 99 } }]) expect(await saveDeadlines(lead, bad)).toMatchObject(failed("invalid_input"));
    expect(await getDeadlines(lead)).toEqual(DEFAULT_DEADLINES);
    expect(await saveDeadlines(lead, CHANGED_ONES)).toMatchObject({ ok: true });
    expect(await getDeadlines(lead)).toEqual(CHANGED_ONES);
    expect((await auditEvents()).filter((e) => e.action === "communication_setup.deadlines_saved").map((e) => e.outcome)).toEqual(["refused", "allowed"]);
    expect((await getAskForm(sam, null, NOW)).deadlines).toEqual(CHANGED_ONES);
  });

  it("a request keeps the ones it was sent under, also when it is changed", async () => {
    const first = await sent(sam, SOON);
    const before = await waiting(first);
    expect(before.short).toBe(false);
    await saveDeadlines(lead, CHANGED_ONES);
    const second = await sent(sam, SOON);
    expect(await waiting(first)).toEqual(before);
    const after = await waiting(second);
    expect(after.short).toBe(true);
    expect(after.answerBy > before.answerBy).toBe(true);
    expect((await getRequest(sam, second, NOW))!.answerBy).toBe(after.answerBy);
    expect((await getAskForm(sam, first, NOW)).deadlines).toEqual(DEFAULT_DEADLINES);
    expect(await changeRequest(sam, first, (await own(first)).stamp, ask({ ...SOON, what: "Trunk or Treat, again" }), NOW)).toMatchObject({ ok: true });
    expect(await waiting(first)).toMatchObject({ short: false, answerBy: before.answerBy });
    // One from before the setting has none kept, and reads the first ones.
    await ownerDb().execute(sql`UPDATE communication_request SET deadlines = NULL WHERE id = ${first}`);
    expect(await waiting(first)).toMatchObject({ short: false, answerBy: before.answerBy });
    expect((await getRequest(lead, first, NOW))!.deadlines).toEqual(DEFAULT_DEADLINES);
  });
});
