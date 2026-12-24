// Story 22.1: the communications plan through the data access layer. Every person and event is made up.
import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AccessRefusedError, type UserActor } from "@/src/access";
import {
  addItem,
  addPlace,
  changePlace,
  CHANGED,
  deleteItem,
  getAddForm,
  getItem,
  getPlan,
  moveDay,
  removePlace,
  takeOff,
  updateItem,
} from "@/src/access/communications";
import { getCommunicationPlaces, getCommunicationsAccess, moveCommunicationsPlace, savePlaceSettings, setCommunicationsOpenTo } from "@/src/access/communications-settings";
import { setCommunicationsAccess } from "@/src/access/users";
import type { ItemInput } from "@/src/communications/model";
import { can, communicationsOpenFor } from "@/src/identity/permissions";
import { staffSessionFrom } from "@/src/identity/session";
import { modulesFor } from "@/app/(staff)/modules";
import { settingsFor } from "@/app/(staff)/settings/list";
import { actorFor, addUser, auditEvents, ownerDb, resetDatabase, signIn } from "./helpers";

const request = vi.hoisted(() => ({ cookie: "" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: request.cookie }),
  cookies: async () => ({ get: () => undefined, set: () => undefined }),
}));

/** A Thursday in church time. */
const NOW = new Date("2026-12-24T18:00:00Z");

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
});

const open = async (to = "everyone") => expect(await setCommunicationsOpenTo(admin, to)).toMatchObject({ ok: true });
const input = (over: Partial<ItemInput> = {}): ItemInput => ({
  title: "Alpha course",
  level: 1,
  when: "event",
  eventDate: "2027-01-11",
  eventTime: "",
  startDate: "",
  weeks: "",
  ownerId: lead.userId,
  audience: "",
  notes: "",
  ...over,
});
const added = async (over: Partial<ItemInput> = {}) => {
  const result = await addItem(lead, input(over), NOW);
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.data.id;
};
const view = async (id: string, actor = lead) => (await getItem(actor, id, NOW))!;
const placeOf = async (id: string, name: string) => {
  const v = await view(id);
  const rule = v.places.find((p) => p.name === name)!;
  return v.itemPlaces.find((p) => p.placeId === rule.id);
};
const daysOf = async (id: string, name: string) => (await placeOf(id, name))?.days.map((d) => d.day) ?? [];
const refused = { ok: false, error: { code: "forbidden" } };

/** Every read and change, on an item that exists. */
async function everything(actor: UserActor | null, id: string) {
  const v = await view(id);
  const itemPlace = v.itemPlaces[0];
  const date = itemPlace.days[0];
  return {
    reads: [() => getPlan(actor, undefined, 1, NOW), () => getItem(actor, id, NOW), () => getAddForm(actor, NOW)],
    changes: [
      () => addItem(actor, input(), NOW),
      () => updateItem(actor, id, input(), { version: v.item.version, moveDays: true }, NOW),
      () => deleteItem(actor, id, v.item.version),
      () => addPlace(actor, id, { placeId: v.places.find((p) => p.name === "Print")!.id, day: "2027-01-04" }),
      () => changePlace(actor, itemPlace.id, { version: itemPlace.version, ownerId: itemPlace.ownerId, state: "ready", detail: "", days: [date.day] }),
      () => removePlace(actor, itemPlace.id),
      () => moveDay(actor, date.id, date.day, "2027-02-07"),
      () => takeOff(actor, date.id, date.day),
    ],
  };
}

const snapshot = async () =>
  (await ownerDb().execute(sql`SELECT (SELECT json_agg(i ORDER BY id) FROM communication_item i) AS items, (SELECT json_agg(p ORDER BY id) FROM communication_item_place p) AS places, (SELECT json_agg(d ORDER BY id) FROM communication_item_date d) AS days`)).rows[0];

describe("who may", () => {
  it("is seen by every active person once open, and changed only with access", async () => {
    for (const role of ["admin", "hiring_manager", "interviewer", "staff"] as const) {
      expect(can(role, "communications.view"), role).toBe(true);
      expect(can(role, "communications.manage"), role).toBe(role === "admin");
      expect(can({ appRole: role, communicationsAccess: true }, "communications.manage"), role).toBe(true);
    }
    expect(can({ appRole: "staff", communicationsAccess: true }, "candidate.view")).toBe(false);
    expect(communicationsOpenFor("nobody", "admin")).toBe(false);
    expect(communicationsOpenFor("admins", "staff")).toBe(false);
    expect(communicationsOpenFor("admins", { appRole: "staff", communicationsAccess: true })).toBe(true);
    expect(communicationsOpenFor("everyone", "staff")).toBe(true);
    for (const [openTo, shown] of [["nobody", false], ["everyone", true]] as const) {
      expect(modulesFor("staff", "nobody", openTo).some((m) => m.key === "communications")).toBe(shown);
    }
    expect([...new Set(settingsFor({ appRole: "staff", communicationsAccess: true }).map((t) => t.group))]).toEqual(["communications"]);
    expect(settingsFor("hiring_manager").some((t) => t.group === "communications")).toBe(false);
  });

  it("refuses every read and change while closed, settings apart", async () => {
    await open();
    const id = await added();
    const kit = await everything(lead, id);
    await open("nobody");
    const before = await snapshot();
    for (const actor of [admin, lead, staff]) {
      await expect(getPlan(actor, undefined, 1, NOW)).rejects.toBeInstanceOf(AccessRefusedError);
      await expect(getItem(actor, id, NOW)).rejects.toBeInstanceOf(AccessRefusedError);
      await expect(getAddForm(actor, NOW)).rejects.toBeInstanceOf(AccessRefusedError);
    }
    for (const change of kit.changes) expect(await change()).toMatchObject(refused);
    expect(await snapshot()).toEqual(before);
    expect(await getCommunicationsAccess(lead)).toBe("nobody");
  });

  it("refuses every change without manage access, and everything signed out, recording it", async () => {
    await open();
    const id = await added();
    const before = await snapshot();
    for (const actor of [staff, hm, null]) {
      const kit = await everything(actor, id);
      for (const change of kit.changes) expect(await change()).toMatchObject(refused);
      await expect(kit.reads[2]()).rejects.toBeInstanceOf(AccessRefusedError);
      await expect(getCommunicationsAccess(actor)).rejects.toBeInstanceOf(AccessRefusedError);
      expect(await setCommunicationsOpenTo(actor, "nobody")).toMatchObject(refused);
      expect(await moveCommunicationsPlace(actor, id, "up")).toMatchObject(refused);
      expect(await savePlaceSettings(actor, id, { name: "x", weekday: 0, spots: "", inUse: true, weeks: [] })).toMatchObject(refused);
    }
    await expect(getPlan(null, undefined, 1, NOW)).rejects.toBeInstanceOf(AccessRefusedError);
    await expect(getItem(null, id, NOW)).rejects.toBeInstanceOf(AccessRefusedError);
    expect(await snapshot()).toEqual(before);
    expect((await auditEvents()).filter((e) => e.outcome === "refused").length).toBeGreaterThan(20);
    // Events name no title or note.
    expect(JSON.stringify((await auditEvents()).filter((e) => e.action.startsWith("communication")))).not.toContain("Alpha");
  });

  it("shows staff the public part only", async () => {
    await open();
    const id = await added({ notes: "Ask the hall first" });
    const theirs = await view(id, staff);
    expect(theirs).toMatchObject({ canManage: false, people: [], missed: [], item: { title: "Alpha course", notes: null } });
    expect(JSON.stringify(theirs)).not.toContain("Ask the hall");
    expect((await view(id)).item.notes).toBe("Ask the hall first");
    expect((await getPlan(staff, "2026-12-24", 1, NOW)).canManage).toBe(false);
  });

  it("switches communications access only by whoever manages users, and follows it at once", async () => {
    expect(await setCommunicationsAccess(hm, hm.userId, true)).toMatchObject(refused);
    const cookie = await signIn("avery@example.org");
    expect((await staffSessionFrom(new Headers({ cookie })))?.communicationsAccess).toBe(true);
    await open();
    expect(await setCommunicationsAccess(admin, lead.userId, false)).toMatchObject({ ok: true, data: { communicationsAccess: false } });
    // The actor built before the switch is refused inside the transaction.
    expect(await addItem(lead, input(), NOW)).toMatchObject(refused);
    expect((await auditEvents()).map((e) => e.action)).toContain("user.communications_access_off");
  });
});

describe("the plan", () => {
  beforeEach(async () => open());

  it("fills in the places and days from the level and date", async () => {
    const id = await added();
    expect(await daysOf(id, "Stage")).toEqual(["2026-12-27", "2027-01-03", "2027-01-10"]);
    expect(await daysOf(id, "Friday email, featured")).toEqual(["2026-12-25"]);
    expect(await daysOf(id, "Friday email, coming up")).toEqual(["2027-01-01", "2027-01-08"]);
    expect(await daysOf(id, "Print")).toEqual([]);
    const v = await view(id);
    expect(v.itemPlaces.every((p) => p.ownerId === lead.userId && p.state === "to_do")).toBe(true);
    expect(v.missed.join(" ")).toContain("Pre-service slides: 3 of 6 Sundays fit");
    const plan = await getPlan(staff, undefined, 1, NOW);
    expect(plan.weeks).toEqual(["2026-12-21"]);
    const stage = plan.places.find((p) => p.name === "Stage")!;
    expect(plan.rows.filter((r) => r.placeId === stage.id)).toMatchObject([{ day: "2026-12-27", title: "Alpha course", owner: "Avery Stone", due: { kind: "later" } }]);
    // Thursday: Friday's email is due, not late, until Friday has passed.
    expect(plan.rows.find((r) => r.day === "2026-12-25")).toMatchObject({ due: { kind: "soon", day: "2026-12-25" } });
    expect(plan.late).toBe(0);
    expect((await getPlan(staff, "2026-12-24", 1, new Date("2026-12-26T18:00:00Z"))).late).toBe(1);
    // Late stays in sight in the weeks after, for whoever changes the plan.
    const after = new Date("2027-01-05T18:00:00Z");
    expect((await getPlan(lead, undefined, 1, after)).overdue).toMatchObject([{ title: "Alpha course", placeName: "Friday email, featured", day: "2026-12-25", due: { kind: "late" } }]);
    expect((await getPlan(staff, undefined, 1, after)).overdue).toEqual([]);
  });

  it("refuses what cannot be added", async () => {
    for (const [over, field] of [
      [{ title: " " }, "title"],
      [{ level: 6 }, "level"],
      [{ eventDate: "2026-12-23" }, "eventDate"],
      [{ eventDate: "2027-02-30" }, "eventDate"],
      [{ when: "ongoing", startDate: "2027-01-01", weeks: "0" }, "weeks"],
      [{ ownerId: "nobody" }, "ownerId"],
    ] as [Partial<ItemInput>, string][]) {
      const result = await addItem(lead, input(over), NOW);
      expect(result, field).toMatchObject({ ok: false, error: { fields: { [field]: expect.any(String) } } });
    }
    expect((await getPlan(lead, undefined, 1, NOW)).empty).toBe(true);
  });

  it("moves the days on a new date only when asked, keeping days set by hand", async () => {
    const id = await added();
    const stage = (await placeOf(id, "Stage"))!;
    expect(await moveDay(lead, stage.days[0].id, "2026-12-27", "2027-02-28")).toMatchObject({ ok: true });
    let v = await view(id);
    expect(await updateItem(lead, id, input({ eventDate: "2027-03-15" }), { version: v.item.version, moveDays: false }, NOW)).toMatchObject({ ok: true });
    expect(await daysOf(id, "Stage")).toEqual(["2027-01-03", "2027-01-10", "2027-02-28"]);
    v = await view(id);
    expect(await updateItem(lead, id, input({ eventDate: "2027-03-15" }), { version: v.item.version, moveDays: true }, NOW)).toMatchObject({ ok: true });
    expect(await daysOf(id, "Stage")).toEqual(["2027-02-28", "2027-03-07", "2027-03-14"]);
  });

  it("lets the second of two people know the item changed", async () => {
    const id = await added();
    const v = await view(id);
    const save = (title: string, actor: UserActor) => updateItem(actor, id, input({ title }), { version: v.item.version, moveDays: false }, NOW);
    const results = await Promise.all([save("First", lead), save("Second", admin)]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toMatchObject({ error: { code: "conflict", message: CHANGED } });
    expect(await deleteItem(lead, id, v.item.version)).toMatchObject({ ok: false, error: { code: "conflict" } });

    // The same for one place; two different places do not clash.
    const [a, b] = (await view(id)).itemPlaces;
    const ready = (p: typeof a) => changePlace(lead, p.id, { version: p.version, ownerId: p.ownerId, state: "ready", detail: "", days: p.days.map((d) => d.day) });
    expect(await Promise.all([ready(a), ready(b)])).toMatchObject([{ ok: true }, { ok: true }]);
    expect(await ready(a)).toMatchObject({ ok: false, error: { code: "conflict" } });
    // A day already moved is not moved again.
    const day = a.days[0];
    expect(await moveDay(lead, day.id, day.day, "2027-04-04")).toMatchObject({ ok: true });
    expect(await takeOff(admin, day.id, day.day)).toMatchObject({ ok: false, error: { code: "conflict" } });
  });

  it("adds, changes, takes off and removes places, and deletes the item with them", async () => {
    const id = await added({ level: 5 });
    const places = (await view(id)).places;
    const print = places.find((p) => p.name === "Print")!;
    expect(await addPlace(lead, id, { placeId: print.id, day: "2027-01-05" })).toMatchObject({ ok: true });
    expect(await addPlace(lead, id, { placeId: print.id, day: "2027-01-06" })).toMatchObject({ ok: false });
    let p = (await placeOf(id, "Print"))!;
    expect(p.days).toMatchObject([{ day: "2027-01-05", byHand: true }]);
    expect(await changePlace(lead, p.id, { version: p.version, ownerId: staff.userId, state: "ready", detail: "150 copies", days: [] })).toMatchObject({ ok: false });
    expect(await changePlace(lead, p.id, { version: p.version, ownerId: staff.userId, state: "ready", detail: "150 copies", days: ["2027-01-07"] })).toMatchObject({ ok: true });
    p = (await placeOf(id, "Print"))!;
    expect(p).toMatchObject({ owner: "Sam Staff", state: "ready", detail: "150 copies" });
    expect(await takeOff(lead, p.days[0].id, "2027-01-07")).toMatchObject({ ok: true });
    expect(await placeOf(id, "Print")).toBeUndefined();
    const center = (await placeOf(id, "Church Center"))!;
    expect(await removePlace(lead, center.id)).toMatchObject({ ok: true });
    expect(await deleteItem(lead, id, (await view(id)).item.version)).toMatchObject({ ok: true });
    expect(await getItem(lead, id, NOW)).toBeNull();
    expect(await snapshot()).toEqual({ items: null, places: null, days: null });
  });

  it("changes the places and weeks in Settings, for what is added from then on", async () => {
    const places = await getCommunicationPlaces(lead);
    expect(places.map((p) => p.name)).toEqual(["Stage", "Friday email, featured", "Friday email, coming up", "Pre-service slides", "Lobby slides", "Social", "Website", "Church Center", "Print"]);
    const stage = places[0];
    expect(await savePlaceSettings(lead, stage.id, { name: "Stage", weekday: 0, spots: "0", inUse: true, weeks: ["3"] })).toMatchObject({ ok: false, error: { fields: { spots: expect.any(String) } } });
    expect(await savePlaceSettings(lead, stage.id, { name: "Platform", weekday: 0, spots: "2", inUse: true, weeks: ["1", "", "", "", ""] })).toMatchObject({ ok: true });
    expect(await moveCommunicationsPlace(lead, stage.id, "down")).toMatchObject({ ok: true });
    const after = await getCommunicationPlaces(lead);
    expect(after[1]).toMatchObject({ name: "Platform", spots: 2, weeks: { 1: 1 } });
    const id = await added();
    expect(await daysOf(id, "Platform")).toEqual(["2027-01-10"]);
    // Put back what the other tests read: this table outlives a reset.
    await savePlaceSettings(lead, stage.id, { name: "Stage", weekday: 0, spots: "1", inUse: true, weeks: ["3", "2", "", "", ""] });
    await moveCommunicationsPlace(lead, stage.id, "up");
  });
});
