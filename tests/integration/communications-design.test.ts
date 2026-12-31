// Who may work on a design job, and its steps.

import { describe, expect, it, vi } from "vitest";
import { AccessRefusedError, type UserActor } from "@/data/access";
import { getRequest, listAllJobs, listMyJobs, setJobDone } from "@/data/access/communications-answers";
import { CHANGED, getItem, getPlan, getToDo } from "@/data/access/communications";
import { addDesignToItem, addJob, askForFacts, checkFacts, getItemDesign, listMyDrafts, markSent, removeJob } from "@/data/access/communications-design";
import { getBrief, saveBrief } from "@/data/access/communications-brief";
import { auditEvents, giveCommunicationsTo } from "./helpers";
import {
  NOW,
  day,
  DRAFT,
  admin,
  lead,
  sam,
  maker,
  other,
  asked,
  view,
  design,
  send,
  askFacts,
  finish,
  check,
  snapshot,
  OK,
  refused,
  setUpFile,
} from "./communications-design-setup";

vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: () => undefined, set: () => undefined }),
}));

setUpFile();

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
