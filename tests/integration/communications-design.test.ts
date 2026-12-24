// Story 22.2: design work, its brief and To do through the data access layer. Every person and event is made up.
import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AccessRefusedError, type UserActor } from "@/src/access";
import { addItem, addPlace, CHANGED, deleteItem, getItem, getPlan, getToDo, markReady, removePlace, updateItem } from "@/src/access/communications";
import { getBrief, getDesignCard, refreshDesignBrief, saveBrief, setDesignPlaces, setDesignState } from "@/src/access/communications-design";
import { getCommunicationsSetup, setCommunicationsOpenTo, setDesignUrl } from "@/src/access/communications-settings";
import { setCommunicationsAccess } from "@/src/access/users";
import type { ItemInput } from "@/src/communications/model";
import { actorFor, addUser, auditEvents, ownerDb, resetDatabase } from "./helpers";

vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: () => undefined, set: () => undefined }),
}));

/** A Thursday in church time. */
const NOW = new Date("2026-12-24T18:00:00Z");
const day = (d: string) => new Date(`${d}T18:00:00Z`);

let admin: UserActor, lead: UserActor, hm: UserActor, staff: UserActor;

beforeEach(async () => {
  await resetDatabase();
  // Off since migration 0081; these rules hold for any place in use.
  await ownerDb().execute(sql`UPDATE communication_place SET in_use = true`);
  admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  hm = actorFor(await addUser({ email: "hm@example.org", name: "Taylor Moss" }));
  staff = actorFor(await addUser({ email: "sam@example.org", name: "Sam Staff", appRole: "staff" }));
  const avery = await addUser({ email: "avery@example.org", name: "Avery Stone", appRole: "staff" });
  const on = await setCommunicationsAccess(admin, avery.id, true);
  if (!on.ok) throw new Error(on.error.message);
  lead = actorFor({ ...avery, communicationsAccess: true });
  expect(await setCommunicationsOpenTo(admin, "everyone")).toMatchObject({ ok: true });
});

const input = (over: Partial<ItemInput> = {}): ItemInput => ({ title: "Alpha course", level: 3, when: "event", eventDate: "2027-02-05", eventTime: "", startDate: "", weeks: "", ownerId: lead.userId, audience: "Families", notes: "Private thought", ...over });

/** A level 3 item with slides and a postcard that need design. */
async function withDesign(over: Partial<ItemInput> = {}) {
  const added = await addItem(lead, input(over), NOW);
  if (!added.ok) throw new Error(JSON.stringify(added.error));
  const id = added.data.id;
  const view = (await getItem(lead, id, NOW))!;
  const rule = (name: string) => view.places.find((p) => p.name === name)!.id;
  expect(await addPlace(lead, id, { placeId: rule("Print"), day: "2027-01-14" })).toMatchObject({ ok: true });
  expect(await setDesignPlaces(lead, id, [rule("Lobby slides"), rule("Print")], NOW)).toMatchObject({ ok: true });
  return { id, rule };
}
const card = async (id: string, now = NOW) => (await getDesignCard(lead, id, now))!;
const brief = async (id: string, now = NOW) => (await getBrief(lead, id, now))!;
const snapshot = async () =>
  (await ownerDb().execute(sql`SELECT (SELECT json_agg(d ORDER BY id) FROM communication_design d) AS design, (SELECT json_agg(p ORDER BY id) FROM communication_item_place p) AS places, (SELECT design_url FROM communication_settings) AS url`)).rows[0];

describe("who may", () => {
  it("refuses every design and To do read and change without manage access, or while closed", async () => {
    const { id, rule } = await withDesign();
    const { version } = await card(id);
    const values = (await brief(id)).values;
    const place = (await getItem(lead, id, NOW))!.itemPlaces[0];
    const before = await snapshot();
    const reads = (a: UserActor | null) => [() => getBrief(a, id, NOW), () => getDesignCard(a, id, NOW), () => getToDo(a, NOW)];
    const changes = (a: UserActor | null) => [
      () => setDesignPlaces(a, id, [rule("Print")], NOW),
      () => saveBrief(a, id, { version, values }, NOW),
      () => refreshDesignBrief(a, id, version, NOW),
      () => setDesignState(a, id, version, "with_design", NOW),
      () => markReady(a, place.id, place.version),
    ];
    for (const actor of [staff, hm, null]) {
      for (const read of reads(actor)) await expect(read()).rejects.toBeInstanceOf(AccessRefusedError);
      for (const change of changes(actor)) expect(await change()).toMatchObject({ ok: false, error: { code: "forbidden" } });
      expect(await setDesignUrl(actor, "https://design.example.org")).toMatchObject({ ok: false, error: { code: "forbidden" } });
    }
    expect(await setCommunicationsOpenTo(admin, "nobody")).toMatchObject({ ok: true });
    for (const actor of [admin, lead]) {
      for (const read of reads(actor)) await expect(read()).rejects.toBeInstanceOf(AccessRefusedError);
      for (const change of changes(actor)) expect(await change()).toMatchObject({ ok: false, error: { code: "forbidden" } });
    }
    expect(await snapshot()).toEqual(before);
    // Events hold no words from the brief.
    expect(JSON.stringify((await auditEvents()).filter((e) => e.action.startsWith("communication")))).not.toMatch(/Alpha|Families|Private/);
  });
});

describe("design work", () => {
  it("fills the brief, dates it, and moves through its states on every view", async () => {
    const { id } = await withDesign();
    // Slides start January 10 (lobby, level 3, two Sundays before February 5 is later); the postcard is due the 14th.
    expect(await card(id)).toMatchObject({ state: "to_send", pieces: ["Lobby slides", "Print"], tooLate: false, late: false, designUrl: "" });
    const b = await brief(id);
    expect(b.values).toMatchObject({ title: "Alpha course", audience: "Families", sizes: ["1920x1080", "4x6 postcard"], bleeds: true, fileTypes: [".jpg", ".pdf"], finalized: null, stockPhotos: null });
    expect(JSON.stringify(b)).not.toContain("Private");
    const chips = async () => (await getItem(staff, id, NOW))!.designs;
    expect(Object.values(await chips())).toHaveLength(2);

    for (const state of ["with_design", "draft_back", "approved"] as const) {
      expect(await setDesignState(lead, id, (await card(id)).version, state, NOW)).toMatchObject({ ok: true });
      expect(Object.values(await chips()).map((d) => d.state)).toEqual([state, state]);
    }
    expect((await card(id)).sentOn).toBe("2026-12-24");
    // Approved: nothing about design is left to do, and the places are still to do.
    const work = await getToDo(lead, NOW);
    expect(work.design).toEqual([]);
    expect(work.places.some((p) => p.placeName === "Print" && p.design?.state === "approved")).toBe(true);
    expect((await getPlan(staff, "2027-01-11", 1, NOW)).rows.find((r) => r.design)).toMatchObject({ design: { state: "approved" }, state: "to_do" });
  });

  it("lists the design step in To do, and calls it late once its day has passed", async () => {
    const { id } = await withDesign();
    const sendBy = (await card(id)).sendBy;
    expect((await getToDo(lead, NOW)).design).toMatchObject([{ itemId: id, state: "to_send", day: sendBy, ownerId: lead.userId, due: { kind: "later" } }]);
    const after = await getToDo(lead, day("2027-01-09"));
    expect(after.design[0].due).toEqual({ kind: "late" });
    expect(after.lateItems).toBe(1);
    // Never a date in the past on the card or the brief.
    const late = await card(id, day("2027-01-09"));
    expect(late).toMatchObject({ tooLate: true, late: true });
    for (const date of [late.sendBy, late.firstDraftOn, late.finalOn]) expect(date >= "2027-01-09").toBe(true);
    expect((await brief(id, day("2027-01-09"))).values.firstDraftOn >= "2027-01-09").toBe(true);
  });

  it("offers a refresh after the item changes and never writes over a person's words", async () => {
    const { id } = await withDesign();
    const first = await brief(id);
    expect(first.stale).toEqual([]);
    const typed = { ...first.values, content: "My own words", description: "Bright", finalized: true, stockPhotos: false };
    expect(await saveBrief(lead, id, { version: first.card.version, values: typed }, NOW)).toMatchObject({ ok: true });
    // A stale version is refused.
    expect(await saveBrief(lead, id, { version: first.card.version, values: typed }, NOW)).toMatchObject({ ok: false, error: { code: "conflict", message: CHANGED } });
    const item = (await getItem(lead, id, NOW))!.item;
    expect(await updateItem(lead, id, input({ title: "Alpha returns", audience: "Everyone" }), { version: item.version, moveDays: false }, NOW)).toMatchObject({ ok: true });
    const changedOne = await brief(id);
    expect(changedOne.stale).toEqual(["title", "audience"]);
    expect(changedOne.values.title).toBe("Alpha course");
    expect(await refreshDesignBrief(lead, id, changedOne.card.version, NOW)).toMatchObject({ ok: true });
    expect((await brief(id)).values).toMatchObject({ title: "Alpha returns", audience: "Everyone", content: "My own words", description: "Bright", finalized: true, stockPhotos: false });
  });

  it("refuses a typed date in the past, drops the work with its last piece and goes with the item", async () => {
    const { id, rule } = await withDesign();
    const b = await brief(id);
    expect(await saveBrief(lead, id, { version: b.card.version, values: { ...b.values, firstDraftOn: "2026-12-01" } }, NOW)).toMatchObject({ ok: false, error: { fields: { firstDraftOn: expect.any(String) } } });
    expect(await setDesignPlaces(lead, id, [rule("Website")], NOW)).toMatchObject({ ok: false });
    expect(await setDesignPlaces(lead, id, [], NOW)).toMatchObject({ ok: true });
    expect(await getBrief(lead, id, NOW)).toBeNull();
    expect(await setDesignPlaces(lead, id, [rule("Print")], NOW)).toMatchObject({ ok: true });
    expect(await deleteItem(lead, id, (await getItem(lead, id, NOW))!.item.version)).toMatchObject({ ok: true });
    expect((await snapshot()).design).toBeNull();
  });

  it("starts over when the pieces it was for are gone, and offers nothing just because time passed", async () => {
    const { id, rule } = await withDesign();
    expect((await brief(id, day("2027-01-09"))).stale).toEqual([]);
    expect(await setDesignState(lead, id, (await card(id)).version, "approved", NOW)).toMatchObject({ ok: true });
    const places = (await getItem(lead, id, NOW))!.itemPlaces;
    for (const p of places.filter((x) => [rule("Lobby slides"), rule("Print")].includes(x.placeId))) expect(await removePlace(lead, p.id)).toMatchObject({ ok: true });
    expect(await getDesignCard(lead, id, NOW)).toBeNull();
    expect(await setDesignPlaces(lead, id, [rule("Social")], NOW)).toMatchObject({ ok: true });
    expect(await card(id)).toMatchObject({ state: "to_send", sentOn: null });
  });

  it("marks a place ready from To do, once", async () => {
    await withDesign();
    const job = (await getToDo(lead, NOW)).places[0];
    expect(await markReady(lead, job.itemPlaceId, job.version)).toMatchObject({ ok: true });
    expect(await markReady(admin, job.itemPlaceId, job.version)).toMatchObject({ ok: false, error: { code: "conflict" } });
    expect((await getToDo(lead, NOW)).places.map((p) => p.itemPlaceId)).not.toContain(job.itemPlaceId);
  });

  it("keeps only an https address for the design site, empty at first", async () => {
    expect((await getCommunicationsSetup(lead)).designUrl).toBe("");
    for (const bad of ["http://design.example.org", "javascript:alert(1)", "design.example.org"]) expect(await setDesignUrl(lead, bad)).toMatchObject({ ok: false, error: { fields: { designUrl: expect.any(String) } } });
    expect(await setDesignUrl(lead, "https://design.example.org/new")).toMatchObject({ ok: true });
    const { id } = await withDesign();
    expect((await card(id)).designUrl).toBe("https://design.example.org/new");
    expect(await setDesignUrl(lead, " ")).toMatchObject({ ok: true });
    expect(JSON.stringify(await auditEvents())).not.toContain("design.example.org");
  });
});
