// Stories 22.2 and 22.7: the design job of a request, its brief, sending it, the facts check and done, through the data access layer. Every person and event is made up.
import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AccessRefusedError, type UserActor } from "@/data/access";
import { getRequest, listAllJobs, listMyJobs, sayYes, setJobDone } from "@/data/access/communication-answers";
import { countRequestsForMenu, listMyRequests, listUnseenAnswers, markAnswersSeen, sendRequest } from "@/data/access/communication-requests";
import { addItem, CHANGED, deleteItem, getAddForm, getItem, getPlan, getToDo, markReady } from "@/data/access/communications";
import { addDesignToItem, addJob, askForFacts, checkFacts, getBrief, getItemDesign, listMyDrafts, markSent, removeJob, saveBrief } from "@/data/access/communications-design";
import { getDesignSite, setDesignUrl } from "@/data/access/communications-settings";
import type { ItemInput } from "@/data/communications/model";
import { blankAnswers } from "@/data/communications/request";
import { actorFor, addUser, auditEvents, giveCommunicationsTo, ownerDb, resetDatabase, setCommunicationsManager } from "./helpers";

vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: () => undefined, set: () => undefined }),
}));

/** A Thursday in church time. */
const NOW = new Date("2026-12-24T18:00:00Z");
const day = (d: string) => new Date(`${d}T18:00:00Z`);
const DRAFT = "https://files.example.org/draft-1";

/** `sam` asks, `maker` has the design job, `lead` answers, `other` has nothing to do with it. */
let admin: UserActor, lead: UserActor, sam: UserActor, maker: UserActor, other: UserActor;

beforeEach(async () => {
  await resetDatabase();
  admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  sam = actorFor(await addUser({ email: "sam@example.org", name: "Sam Staff", appRole: "staff" }));
  maker = actorFor(await addUser({ email: "riley@example.org", name: "Riley Fox", appRole: "staff" }));
  other = actorFor(await addUser({ email: "taylor@example.org", name: "Taylor Moss", appRole: "staff" }));
  const avery = await addUser({ email: "avery@example.org", name: "Avery Stone", appRole: "staff" });
  await setCommunicationsManager(avery.id, true);
  lead = actorFor({ ...avery, communicationsAccess: true });
  await giveCommunicationsTo("everyone");
});

/** Sam's request with a design, answered yes. */
async function asked(from: UserActor = sam) {
  const answers = { ...blankAnswers(), needs: ["tell", "design"] as ("tell" | "design")[], time: "5:00 PM", place: "Fellowship hall", text: { why: "Free soup", action: "Come", size: "event", made: "A slide", seen: "Secret neighbors" }, lists: { used: ["Slides"] } };
  const sent = await sendRequest(from, { what: "Soup Supper", audience: "Families", when: "date", date: "2027-02-21", note: "", answers, askedBy: "" }, NOW);
  if (!sent.ok) throw new Error(JSON.stringify(sent.error));
  const id = sent.data.id;
  const { places } = await getAddForm(lead, NOW);
  const placeIds = places.filter((p) => ["Lobby slides", "Social"].includes(p.name)).map((p) => p.id);
  const stamp = (await getRequest(lead, id, NOW))!.stamp;
  const yes = await sayYes(lead, id, stamp, { level: 4, placeIds, when: "event", date: "", weeks: "", jobs: [{ kind: "design", ownerId: maker.userId, dueOn: "2027-01-29" }], line: "" }, NOW);
  if (!yes.ok) throw new Error(JSON.stringify(yes.error));
  return id;
}
const view = async (id: string, who = lead, now = NOW) => (await getRequest(who, id, now))!;
const design = async (id: string, who = lead, now = NOW) => (await view(id, who, now)).design!;
const send = async (id: string, who: UserActor, sent = true) => {
  const d = await design(id);
  return markSent(who, d.jobId, d.version, sent, NOW);
};
const askFacts = async (id: string, who: UserActor, link = DRAFT) => {
  const d = await design(id);
  return askForFacts(who, d.jobId, d.version, link, NOW);
};
const finish = async (id: string, who: UserActor, done = true, link = "") => setJobDone(who, (await design(id)).jobId, { done, link }, NOW);
const check = async (id: string, right: boolean, note = "", who = sam) => {
  const d = await design(id);
  return checkFacts(who, d.jobId, d.version, { right, note }, NOW);
};
const snapshot = async () =>
  (await ownerDb().execute(sql`SELECT (SELECT json_agg(d ORDER BY job_id) FROM communication_design_work d) AS design, (SELECT json_agg(j ORDER BY id) FROM communication_job j) AS jobs, (SELECT count(*) FROM communication_request) AS requests, (SELECT design_url FROM communication_settings) AS url`)).rows[0];
const OK = { ok: true };
const refused = (code: string) => ({ ok: false, error: { code } });

describe("who may", () => {
  it("shows the brief to whoever works on it, the draft to the asker, and nothing to anyone else", async () => {
    const id = await asked();
    for (const who of [lead, maker]) expect((await design(id, who)).work).toMatchObject({ designUrl: "" });
    expect((await design(id, sam)).work).toBeNull();
    expect(await getRequest(other, id, NOW)).toBeNull();
    expect(await getBrief(maker, id, NOW)).toMatchObject({ what: "Soup Supper" });
    for (const who of [sam, other]) expect(await getBrief(who, id, NOW)).toBeNull();
  });

  it("refuses every change to someone with no part in it, and to everyone while closed", async () => {
    const id = await asked();
    expect(await send(id, maker)).toMatchObject(OK);
    expect(await askFacts(id, maker)).toMatchObject(OK);
    const d = await design(id);
    const item = (await view(id)).itemId!;
    const values = d.work!.values;
    const before = await snapshot();
    const changes = (a: UserActor | null) => [
      () => saveBrief(a, d.jobId, { version: d.version, values }, NOW),
      () => markSent(a, d.jobId, d.version, false, NOW),
      () => askForFacts(a, d.jobId, d.version, DRAFT, NOW),
      () => setJobDone(a, d.jobId, { done: true, link: "" }, NOW),
      () => addJob(a, id, "video"),
      () => removeJob(a, d.jobId),
      () => addDesignToItem(a, item, NOW),
    ];
    for (const who of [sam, other, null]) for (const run of changes(who)) expect(await run()).toMatchObject({ ok: false });
    for (const who of [lead, maker, other, null]) expect(await checkFacts(who, d.jobId, d.version, { right: true, note: "" }, NOW)).toMatchObject({ ok: false });
    // The one with the job works on it, but does not add or remove.
    for (const run of changes(maker).slice(4)) expect(await run()).toMatchObject(refused("forbidden"));
    await expect(getItemDesign(maker, item, NOW)).rejects.toBeInstanceOf(AccessRefusedError);
    await giveCommunicationsTo("nobody");
    for (const who of [admin, lead, sam]) {
      for (const run of [...changes(who), () => checkFacts(who, d.jobId, d.version, { right: true, note: "" }, NOW)]) expect(await run()).toMatchObject(refused("forbidden"));
      for (const read of [() => getBrief(who, id, NOW), () => getItemDesign(who, item, NOW), () => listMyDrafts(who)]) await expect(read()).rejects.toBeInstanceOf(AccessRefusedError);
    }
    // Whoever has the job sees the rest of nothing (story 19.22)...
    for (const run of changes(maker).slice(4)) expect(await run()).toMatchObject(refused("forbidden"));
    for (const read of [() => getItemDesign(maker, item, NOW), () => listMyDrafts(maker)]) await expect(read()).rejects.toBeInstanceOf(AccessRefusedError);
    expect(await snapshot()).toEqual(before);
    // ...and still does the job, with no way from it into the plan.
    expect((await listMyJobs(maker, NOW)).jobs).toHaveLength(1);
    const seen = (await getRequest(maker, id, NOW))!;
    expect(seen).toMatchObject({ open: false, canManage: false, itemId: null, places: [], notes: [], reply: "", answeredBy: "" });
    expect(seen.jobs.map((j) => j.ownerId)).toEqual([maker.userId]);
    expect(await getBrief(maker, id, NOW)).not.toBeNull();
    for (const run of changes(maker).slice(0, 1)) expect(await run()).toMatchObject(OK);
    expect(await setJobDone(maker, d.jobId, { done: true, link: "" }, NOW)).toMatchObject(OK);
  });

  it("records no words from the brief, the draft or what was said about it", async () => {
    const id = await asked();
    const d = await design(id);
    expect(await saveBrief(maker, d.jobId, { version: d.version, values: { ...d.work!.values, description: "Secret look" } }, NOW)).toMatchObject(OK);
    expect(await send(id, maker)).toMatchObject(OK);
    expect(await askFacts(id, maker)).toMatchObject(OK);
    expect(await check(id, false, "Secret time")).toMatchObject(OK);
    expect(JSON.stringify((await auditEvents()).filter((e) => e.action.startsWith("communication")))).not.toMatch(/Soup|Secret|files\.example/);
  });
});

describe("the steps", () => {
  it("go from the brief to done, on the request, the plan and every list", async () => {
    const id = await asked();
    const item = (await view(id)).itemId!;
    expect(await design(id)).toMatchObject({ state: "to_send", version: "", sendBy: "2027-01-22", firstDraftOn: "2027-01-27", finalOn: "2027-01-29", late: false, tooLate: false, askerChecks: true });
    const chips = async () => Object.values((await getItem(sam, item, NOW))!.designs).map((d) => d.state);
    // Asked for on slides only, so social does not wait for it.
    expect(await chips()).toEqual(["to_send"]);

    expect(await send(id, maker)).toMatchObject(OK);
    expect(await design(id)).toMatchObject({ state: "with_design", sentOn: "2026-12-24" });
    expect((await listMyJobs(maker, NOW)).jobs).toMatchObject([{ step: { state: "with_design", day: "2027-01-29", late: false } }]);
    expect(await chips()).toEqual(["with_design"]);
    // Whoever has it says it is done; nobody approves it here.
    expect(await finish(id, maker, true, "files.example.org")).toMatchObject({ ok: false, error: { fields: { link: expect.any(String) } } });
    expect(await finish(id, maker, true, "https://files.example.org/final")).toMatchObject(OK);
    expect(await chips()).toEqual(["done"]);
    expect((await view(id, sam)).jobs).toMatchObject([{ doneOn: "2026-12-24", link: "https://files.example.org/final" }]);
    expect((await listAllJobs(lead, NOW)).jobs).toEqual([]);
    const week = (await getPlan(sam, "2027-02-01", 4, NOW)).rows.filter((r) => r.design);
    expect(week.length).toBeGreaterThan(0);
    expect(week[0]).toMatchObject({ design: { state: "done" }, state: "to_do" });

    // Put right: not done after all, then not even sent.
    expect(await finish(id, maker, false)).toMatchObject(OK);
    expect(await design(id)).toMatchObject({ state: "with_design", sentOn: "2026-12-24" });
    expect((await view(id)).jobs[0]).toMatchObject({ doneOn: null, link: "" });
    expect(await send(id, maker, false)).toMatchObject(OK);
    expect(await design(id)).toMatchObject({ state: "to_send", sentOn: null });
  });

  it("are done without being sent when we made it ourselves, and sent only once", async () => {
    const id = await asked();
    const d = await design(id);
    const both = await Promise.all([markSent(lead, d.jobId, d.version, true, NOW), markSent(maker, d.jobId, d.version, true, NOW)]);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    expect(both.find((r) => !r.ok)).toMatchObject({ error: { code: "conflict", message: CHANGED } });
    const own = await asked();
    expect(await finish(own, lead)).toMatchObject(OK);
    expect(await design(own)).toMatchObject({ state: "done", sentOn: null });
  });

  it("are late once their day has passed, and never offer a day gone by", async () => {
    const id = await asked();
    const late = await design(id, lead, day("2027-01-25"));
    expect(late).toMatchObject({ late: true, tooLate: true });
    for (const date of [late.sendBy, late.firstDraftOn, late.finalOn]) expect(date >= "2027-01-25").toBe(true);
    expect((await getToDo(lead, NOW)).late).toBe(0);
    expect((await getToDo(lead, day("2027-01-25"))).late).toBe(1);
  });

  it("keeps a brief as typed, refuses a day gone by and a stale page", async () => {
    const id = await asked();
    const d = await design(id);
    const values = { ...d.work!.values, content: "My own words", finalized: true, stockPhotos: false };
    expect(await saveBrief(maker, d.jobId, { version: d.version, values: { ...values, firstDraftOn: "2026-12-01" } }, NOW)).toMatchObject({ ok: false, error: { fields: { firstDraftOn: expect.any(String) } } });
    expect(await saveBrief(maker, d.jobId, { version: d.version, values }, NOW)).toMatchObject(OK);
    expect(await saveBrief(lead, d.jobId, { version: d.version, values }, NOW)).toMatchObject({ ok: false, error: { code: "conflict", message: CHANGED } });
    expect((await getBrief(lead, id, NOW))!.values).toEqual(values);
    expect(await send(id, maker)).toMatchObject(OK);
    expect((await design(id)).work!.values).toEqual(values);
  });
});

describe("the asker and the draft", () => {
  it("is asked only when someone wants it, and whoever works on it reads what they said", async () => {
    const id = await asked();
    await markAnswersSeen(sam, await listUnseenAnswers(sam));
    expect(await askFacts(id, maker)).toMatchObject(refused("conflict"));
    expect(await send(id, maker)).toMatchObject(OK);
    // Sent, and nobody has asked them anything.
    expect(await listMyDrafts(sam)).toEqual([]);
    expect(await countRequestsForMenu(sam)).toBe(0);
    expect(await check(id, true)).toMatchObject(refused("conflict"));
    for (const bad of ["", "files.example.org"]) expect(await askFacts(id, maker, bad)).toMatchObject({ ok: false, error: { fields: { link: expect.any(String) } } });
    expect(await askFacts(id, maker)).toMatchObject(OK);
    expect(await listMyDrafts(sam)).toEqual([{ id, what: "Soup Supper" }]);
    expect(await countRequestsForMenu(sam)).toBe(1);
    expect(await design(id, sam)).toMatchObject({ draftLink: DRAFT, facts: null, work: null });

    expect(await check(id, false, " ")).toMatchObject({ ok: false, error: { fields: { note: expect.any(String) } } });
    expect(await check(id, false, "It starts at 6:00.")).toMatchObject(OK);
    expect(await countRequestsForMenu(sam)).toBe(0);
    expect(await design(id)).toMatchObject({ state: "with_design", facts: "wrong", factsNote: "It starts at 6:00." });
    expect((await listMyJobs(maker, NOW)).jobs[0]!.step).toMatchObject({ facts: "wrong" });
    // A newer draft is a new question.
    expect(await askFacts(id, lead, `${DRAFT}-b`)).toMatchObject(OK);
    expect(await design(id, sam)).toMatchObject({ draftLink: `${DRAFT}-b`, facts: null, factsNote: "" });
    expect(await check(id, true)).toMatchObject(OK);
    expect(await design(id)).toMatchObject({ facts: "right" });
  });

  it("does not hold anything up, and someone who handles requests is not asked", async () => {
    const id = await asked();
    expect(await send(id, maker)).toMatchObject(OK);
    expect(await askFacts(id, maker)).toMatchObject(OK);
    expect(await finish(id, maker)).toMatchObject(OK);
    expect(await listMyDrafts(sam)).toEqual([]);
    expect(await check(id, true)).toMatchObject(refused("conflict"));
    const own = await asked(lead);
    expect(await send(own, maker)).toMatchObject(OK);
    expect(await design(own)).toMatchObject({ askerChecks: false });
    expect(await askFacts(own, maker)).toMatchObject(refused("conflict"));
  });
});

describe("adding and removing", () => {
  const input = (over: Partial<ItemInput> = {}): ItemInput => ({ title: "Alpha course", level: 3, when: "event", eventDate: "2027-02-05", eventTime: "7 pm", startDate: "", weeks: "", ownerId: lead.userId, audience: "Families", notes: "Private thought", ...over });

  it("gives something on the plan with no request one of its own, once", async () => {
    for (const over of [{}, { title: "Coffee team", when: "ongoing" as const, eventDate: "", startDate: "2027-01-04", weeks: "4" }]) {
      const added = await addItem(lead, input(over), NOW);
      if (!added.ok) throw new Error(JSON.stringify(added.error));
      expect(await getItemDesign(lead, added.data.id, NOW)).toBeNull();
      const made = await addDesignToItem(lead, added.data.id, NOW);
      if (!made.ok) throw new Error(JSON.stringify(made.error));
      expect(await addDesignToItem(lead, added.data.id, NOW)).toMatchObject({ ok: true, data: { id: made.data.id } });
      expect(await getItemDesign(lead, added.data.id, NOW)).toMatchObject({ requestId: made.data.id, step: { state: "to_send" } });
      const v = await view(made.data.id);
      expect(v).toMatchObject({ status: "planned", mine: true, unseen: false, itemId: added.data.id });
      expect(v.jobs).toHaveLength(1);
      expect(JSON.stringify(v)).not.toContain("Private");
    }
    expect((await listMyRequests(lead)).map((r) => [r.what, r.answers.when])).toEqual([["Coffee team", "none"], ["Alpha course", "date"]]);
  });

  it("adds a job once to a request with its yes, and takes it off with its brief", async () => {
    const id = await asked();
    expect(await addJob(lead, id, "design")).toMatchObject(refused("conflict"));
    expect(await addJob(lead, id, "video")).toMatchObject(OK);
    expect(await send(id, maker)).toMatchObject(OK);
    expect(await removeJob(lead, (await design(id)).jobId)).toMatchObject(OK);
    const v = await view(id);
    expect(v.jobs.map((j) => j.kind)).toEqual(["video"]);
    expect(v.design).toBeNull();
    expect((await snapshot()).design).toBeNull();
  });

  it("stays with the request when the plan's item is deleted", async () => {
    const id = await asked();
    const item = (await view(id)).itemId!;
    expect(await deleteItem(lead, item, (await getItem(lead, item, NOW))!.item.version)).toMatchObject(OK);
    expect(await design(id)).toMatchObject({ state: "to_send" });
  });

  it("marks one thing ready in several places at once, or in none of them", async () => {
    await asked();
    await asked();
    const open = async () => (await getToDo(lead, NOW)).places;
    const [first, ...rest] = await open();
    const second = rest.find((p) => p.itemId === first!.itemId)!;
    const other = rest.find((p) => p.itemId !== first!.itemId)!;
    const of = (p: { itemPlaceId: string; version: number }, by = 0) => ({ id: p.itemPlaceId, version: p.version + by });
    const before = (await open()).length;
    expect(await markReady(lead, [of(first!), of(second, 1)])).toMatchObject(refused("conflict"));
    expect(await markReady(lead, [of(first!), of(other)])).toMatchObject(refused("not_found"));
    expect(await markReady(lead, [])).toMatchObject(refused("not_found"));
    expect((await open()).length).toBe(before);
    expect(await markReady(lead, [of(first!), of(second)])).toMatchObject(OK);
    expect(await markReady(admin, [of(first!)])).toMatchObject(refused("conflict"));
    expect((await open()).map((p) => p.itemPlaceId)).not.toEqual(expect.arrayContaining([first!.itemPlaceId]));
    expect((await open()).length).toBe(before - 2);
  });

  it("keeps only an https address for the design site, empty at first", async () => {
    expect(await getDesignSite(lead)).toBe("");
    for (const bad of ["http://design.example.org", "javascript:alert(1)", "design.example.org"]) expect(await setDesignUrl(lead, bad)).toMatchObject({ ok: false, error: { fields: { designUrl: expect.any(String) } } });
    expect(await setDesignUrl(sam, "https://design.example.org")).toMatchObject(refused("forbidden"));
    expect(await setDesignUrl(lead, "https://design.example.org/new")).toMatchObject(OK);
    expect((await design(await asked())).work!.designUrl).toBe("https://design.example.org/new");
    expect(await setDesignUrl(lead, " ")).toMatchObject(OK);
    expect(JSON.stringify(await auditEvents())).not.toContain("design.example.org");
  });
});
