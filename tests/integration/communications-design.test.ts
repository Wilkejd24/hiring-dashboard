// Stories 22.2 and 22.7: the design job of a request, its brief, the draft and the yes, through the data access layer. Every person and event is made up.
import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AccessRefusedError, type UserActor } from "@/src/access";
import { getRequest, listAllJobs, listMyJobs, sayYes, setJobDone } from "@/src/access/communication-answers";
import { countRequestsForMenu, listMyRequests, listUnseenAnswers, markAnswersSeen, sendRequest } from "@/src/access/communication-requests";
import { addItem, CHANGED, deleteItem, getAddForm, getItem, getPlan, getToDo, markReady } from "@/src/access/communications";
import { addDesignToItem, addJob, checkFacts, getBrief, getItemDesign, listMyDrafts, moveDesign, removeJob, saveBrief } from "@/src/access/communications-design";
import { getDesignSite, setCommunicationsOpenTo, setDesignUrl } from "@/src/access/communications-settings";
import { setCommunicationsAccess } from "@/src/access/users";
import type { DesignState } from "@/src/communications/design";
import type { ItemInput } from "@/src/communications/model";
import { blankAnswers } from "@/src/communications/request";
import { actorFor, addUser, auditEvents, ownerDb, resetDatabase } from "./helpers";

vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: () => undefined, set: () => undefined }),
}));

/** A Thursday in church time. */
const NOW = new Date("2026-12-24T18:00:00Z");
const day = (d: string) => new Date(`${d}T18:00:00Z`);
const DRAFT = "https://files.example.org/draft-1";

/** `sam` asks, `maker` has the design job, `lead` answers and approves, `other` has nothing to do with it. */
let admin: UserActor, lead: UserActor, sam: UserActor, maker: UserActor, other: UserActor;

beforeEach(async () => {
  await resetDatabase();
  admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  sam = actorFor(await addUser({ email: "sam@example.org", name: "Sam Staff", appRole: "staff" }));
  maker = actorFor(await addUser({ email: "riley@example.org", name: "Riley Fox", appRole: "staff" }));
  other = actorFor(await addUser({ email: "taylor@example.org", name: "Taylor Moss", appRole: "staff" }));
  const avery = await addUser({ email: "avery@example.org", name: "Avery Stone", appRole: "staff" });
  const on = await setCommunicationsAccess(admin, avery.id, true);
  if (!on.ok) throw new Error(on.error.message);
  lead = actorFor({ ...avery, communicationsAccess: true });
  expect(await setCommunicationsOpenTo(admin, "everyone")).toMatchObject({ ok: true });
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
const move = async (id: string, who: UserActor, to: DesignState, link = "", now = NOW) => {
  const d = await design(id, lead, now);
  return moveDesign(who, d.jobId, d.version, to, link, now);
};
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
    expect((await design(id)).work).toMatchObject({ canApprove: true });
    expect((await design(id, maker)).work).toMatchObject({ canApprove: false });
    expect((await design(id, sam)).work).toBeNull();
    expect(await getRequest(other, id, NOW)).toBeNull();
    expect(await getBrief(maker, id, NOW)).toMatchObject({ what: "Soup Supper" });
    for (const who of [sam, other]) expect(await getBrief(who, id, NOW)).toBeNull();
  });

  it("refuses every change to someone with no part in it, and to everyone while closed", async () => {
    const id = await asked();
    expect(await move(id, maker, "draft_back", DRAFT)).toMatchObject(OK);
    const d = await design(id);
    const item = (await view(id)).itemId!;
    const values = d.work!.values;
    const before = await snapshot();
    const changes = (a: UserActor | null) => [
      () => saveBrief(a, d.jobId, { version: d.version, values }, NOW),
      () => moveDesign(a, d.jobId, d.version, "with_design", "", NOW),
      () => moveDesign(a, d.jobId, d.version, "approved", "", NOW),
      () => addJob(a, id, "video"),
      () => removeJob(a, d.jobId),
      () => addDesignToItem(a, item, NOW),
    ];
    for (const who of [sam, other, null]) for (const run of changes(who)) expect(await run()).toMatchObject({ ok: false });
    for (const who of [lead, maker, other, null]) expect(await checkFacts(who, d.jobId, d.version, { right: true, note: "" }, NOW)).toMatchObject({ ok: false });
    // The one with the job works on it, but does not approve, add or remove.
    for (const run of changes(maker).slice(2)) expect(await run()).toMatchObject(refused("forbidden"));
    await expect(getItemDesign(maker, item, NOW)).rejects.toBeInstanceOf(AccessRefusedError);
    expect(await setCommunicationsOpenTo(admin, "nobody")).toMatchObject(OK);
    for (const who of [admin, lead, maker, sam]) {
      for (const run of [...changes(who), () => checkFacts(who, d.jobId, d.version, { right: true, note: "" }, NOW)]) expect(await run()).toMatchObject(refused("forbidden"));
      for (const read of [() => getBrief(who, id, NOW), () => getItemDesign(who, item, NOW), () => listMyDrafts(who)]) await expect(read()).rejects.toBeInstanceOf(AccessRefusedError);
    }
    expect(await snapshot()).toEqual(before);
  });

  it("records no words from the brief, the draft or what was said about it", async () => {
    const id = await asked();
    const d = await design(id);
    expect(await saveBrief(maker, d.jobId, { version: d.version, values: { ...d.work!.values, description: "Secret look" } }, NOW)).toMatchObject(OK);
    expect(await move(id, maker, "draft_back", DRAFT)).toMatchObject(OK);
    expect(await check(id, false, "Secret time")).toMatchObject(OK);
    expect(JSON.stringify((await auditEvents()).filter((e) => e.action.startsWith("communication")))).not.toMatch(/Soup|Secret|files\.example/);
  });
});

describe("the steps", () => {
  it("go from the brief to the yes, on the request, the plan and every list", async () => {
    const id = await asked();
    const item = (await view(id)).itemId!;
    expect(await design(id)).toMatchObject({ state: "to_send", version: "", sendBy: "2027-01-22", firstDraftOn: "2027-01-27", finalOn: "2027-01-29", late: false, tooLate: false, askerChecks: true });
    const chips = async () => Object.values((await getItem(sam, item, NOW))!.designs).map((d) => d.state);
    // Asked for on slides only, so social does not wait for it.
    expect(await chips()).toEqual(["to_send"]);

    expect(await move(id, maker, "with_design")).toMatchObject(OK);
    expect(await design(id)).toMatchObject({ state: "with_design", sentOn: "2026-12-24" });
    expect((await listMyJobs(maker, NOW)).jobs).toMatchObject([{ step: { state: "with_design", day: "2027-01-27", late: false } }]);
    expect(await move(id, maker, "draft_back", "files.example.org")).toMatchObject({ ok: false, error: { fields: { link: expect.any(String) } } });
    expect(await move(id, maker, "draft_back", DRAFT)).toMatchObject(OK);
    expect(await chips()).toEqual(["draft_back"]);
    expect(await move(id, maker, "approved")).toMatchObject(refused("forbidden"));
    expect(await move(id, lead, "approved", "https://files.example.org/final")).toMatchObject(OK);
    expect(await chips()).toEqual(["approved"]);
    expect((await view(id, sam)).jobs).toMatchObject([{ doneOn: "2026-12-24", link: "https://files.example.org/final" }]);
    expect((await listAllJobs(lead, NOW)).jobs).toEqual([]);
    const week = (await getPlan(sam, "2027-02-01", 4, NOW)).rows.filter((r) => r.design);
    expect(week.length).toBeGreaterThan(0);
    expect(week[0]).toMatchObject({ design: { state: "approved" }, state: "to_do" });

    // Put right: not approved after all, with the same draft.
    expect(await move(id, maker, "draft_back")).toMatchObject(refused("forbidden"));
    expect(await move(id, lead, "draft_back")).toMatchObject(OK);
    expect(await design(id)).toMatchObject({ state: "draft_back", draftLink: DRAFT });
    expect((await view(id)).jobs[0]).toMatchObject({ doneOn: null, link: "" });
  });

  it("cannot skip the draft, be done twice, or be marked done like other jobs", async () => {
    const id = await asked();
    const d = await design(id);
    expect(await moveDesign(lead, d.jobId, d.version, "approved", "", NOW)).toMatchObject(refused("conflict"));
    expect(await setJobDone(maker, d.jobId, { done: true, link: "" }, NOW)).toMatchObject(refused("conflict"));
    const both = await Promise.all([moveDesign(lead, d.jobId, d.version, "with_design", "", NOW), moveDesign(maker, d.jobId, d.version, "with_design", "", NOW)]);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    expect(both.find((r) => !r.ok)).toMatchObject({ error: { code: "conflict", message: CHANGED } });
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
    expect(await move(id, maker, "with_design")).toMatchObject(OK);
    expect((await design(id)).work!.values).toEqual(values);
  });
});

describe("the asker and the draft", () => {
  it("is asked once there is something to see, and whoever approves reads what they said", async () => {
    const id = await asked();
    await markAnswersSeen(sam, await listUnseenAnswers(sam));
    expect(await countRequestsForMenu(sam)).toBe(0);
    // A draft without a link cannot be checked.
    expect(await move(id, maker, "draft_back")).toMatchObject(OK);
    expect(await listMyDrafts(sam)).toEqual([]);
    expect(await check(id, true)).toMatchObject(refused("conflict"));
    expect(await move(id, maker, "with_design")).toMatchObject(OK);
    expect(await move(id, maker, "draft_back", DRAFT)).toMatchObject(OK);
    expect(await listMyDrafts(sam)).toEqual([{ id, what: "Soup Supper" }]);
    expect(await countRequestsForMenu(sam)).toBe(1);
    expect(await design(id, sam)).toMatchObject({ draftLink: DRAFT, facts: null, work: null });

    expect(await check(id, false, " ")).toMatchObject({ ok: false, error: { fields: { note: expect.any(String) } } });
    expect(await check(id, false, "It starts at 6:00.")).toMatchObject(OK);
    expect(await countRequestsForMenu(sam)).toBe(0);
    expect(await design(id)).toMatchObject({ state: "draft_back", facts: "wrong", factsNote: "It starts at 6:00." });
    expect((await listAllJobs(lead, NOW)).jobs[0]!.step).toMatchObject({ facts: "wrong" });
    // Changes: the next draft is a new one, asked about again.
    expect(await move(id, lead, "with_design")).toMatchObject(OK);
    expect(await design(id, sam)).toMatchObject({ draftLink: "", facts: null, factsNote: "" });
    expect(await move(id, maker, "draft_back", DRAFT)).toMatchObject(OK);
    expect(await check(id, true)).toMatchObject(OK);
    expect(await design(id)).toMatchObject({ state: "draft_back", facts: "right" });
  });

  it("does not hold up the yes, and is not asked of someone who approves anyway", async () => {
    const id = await asked();
    expect(await move(id, maker, "draft_back", DRAFT)).toMatchObject(OK);
    expect(await move(id, lead, "approved")).toMatchObject(OK);
    expect(await listMyDrafts(sam)).toEqual([]);
    const own = await asked(lead);
    expect(await move(own, maker, "draft_back", DRAFT)).toMatchObject(OK);
    expect(await design(own)).toMatchObject({ askerChecks: false });
    expect(await listMyDrafts(lead)).toEqual([]);
    expect(await countRequestsForMenu(lead)).toBe(0);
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
    expect(await move(id, maker, "with_design")).toMatchObject(OK);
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

  it("marks a place ready from To do, once", async () => {
    await asked();
    const job = (await getToDo(lead, NOW)).places[0]!;
    expect(await markReady(lead, job.itemPlaceId, job.version)).toMatchObject(OK);
    expect(await markReady(admin, job.itemPlaceId, job.version)).toMatchObject(refused("conflict"));
    expect((await getToDo(lead, NOW)).places.map((p) => p.itemPlaceId)).not.toContain(job.itemPlaceId);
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
