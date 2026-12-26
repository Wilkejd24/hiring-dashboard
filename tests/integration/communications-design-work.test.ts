// The asker's say on the draft, and adding and removing jobs.

import { describe, expect, it, vi } from "vitest";
import { listMyJobs } from "@/data/access/communications-answers";
import { countRequestsForMenu, listMyRequests, listUnseenAnswers, markAnswersSeen } from "@/data/access/communications-requests";
import { addItem, deleteItem, getItem, getToDo, markReady } from "@/data/access/communications";
import { addDesignToItem, addJob, getItemDesign, listMyDrafts, removeJob } from "@/data/access/communications-design";
import { getDesignSite, setDesignUrl } from "@/data/access/communications-settings";
import type { ItemInput } from "@/data/communications/model";
import { auditEvents } from "./helpers";
import {
  NOW,
  DRAFT,
  admin,
  lead,
  sam,
  maker,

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
