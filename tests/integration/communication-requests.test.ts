// Story 22.3: staff requests through the data access layer. Every person and event is made up.
import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AccessRefusedError, type UserActor } from "@/src/access";
import {
  ALREADY_ANSWERED,
  changeRequest,
  declineRequest,
  getAskForm,
  listMyRequests,
  listUnseenAnswers,
  listWaitingRequests,
  markAnswersSeen,
  REQUEST_CHANGED,
  REQUEST_GONE,
  sendRequest,
  takeBackRequest,
} from "@/src/access/communication-requests";
import { addItem, deleteItem, getAddForm, getItem } from "@/src/access/communications";
import { setCommunicationsOpenTo } from "@/src/access/communications-settings";
import { setCommunicationsAccess } from "@/src/access/users";
import type { ItemInput, RequestInput } from "@/src/communications/model";
import { actorFor, addUser, auditEvents, ownerDb, resetDatabase } from "./helpers";

/** A Thursday in church time. */
const NOW = new Date("2026-12-24T18:00:00Z");

let admin: UserActor, lead: UserActor, sam: UserActor, riley: UserActor;

beforeEach(async () => {
  await resetDatabase();
  admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  sam = actorFor(await addUser({ email: "sam@example.org", name: "Sam Staff", appRole: "staff" }));
  riley = actorFor(await addUser({ email: "riley@example.org", name: "Riley Fox", appRole: "interviewer" }));
  const avery = await addUser({ email: "avery@example.org", name: "Avery Stone", appRole: "staff" });
  const on = await setCommunicationsAccess(admin, avery.id, true);
  if (!on.ok) throw new Error(on.error.message);
  lead = actorFor({ ...avery, communicationsAccess: true });
  await open();
});

async function open(to = "everyone") {
  expect(await setCommunicationsOpenTo(admin, to)).toMatchObject({ ok: true });
}
const ask = (over: Partial<RequestInput> = {}): RequestInput => ({ what: "Trunk or Treat", audience: "Families", when: "date", date: "2027-03-14", note: "Bring candy", ...over });
const sent = async (actor = sam, over: Partial<RequestInput> = {}) => {
  const result = await sendRequest(actor, ask(over), NOW);
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.data.id;
};
const own = async (id: string, actor = sam) => (await listMyRequests(actor)).find((r) => r.id === id)!;
const item = (over: Partial<ItemInput> = {}): ItemInput => ({ title: "Trunk or Treat", level: 4, when: "event", eventDate: "2027-03-14", eventTime: "", startDate: "", weeks: "", ownerId: lead.userId, audience: "Families", notes: "Bring candy", ...over });
const from = async (id: string, actor = sam) => ({ id, stamp: (await own(id, actor)).stamp });
const put = async (id: string) => {
  const result = await addItem(lead, item(), NOW, await from(id));
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.data.id;
};
const rows = async () => (await ownerDb().execute(sql`SELECT * FROM communication_request ORDER BY id`)).rows;
const count = async (table: "communication_item" | "communication_request") => Number((await ownerDb().execute(sql.raw(`SELECT count(*) AS n FROM ${table}`))).rows[0]!.n);
const failed = (code: string, message?: string) => ({ ok: false, error: { code, ...(message ? { message } : {}) } });

describe("asking", () => {
  it("takes three answers and a note, and reads back as sent", async () => {
    const id = await sent();
    expect(await own(id)).toMatchObject({ what: "Trunk or Treat", audience: "Families", date: "2027-03-14", note: "Bring candy", status: "sent", unseen: false });
    expect(await own(await sent(sam, { when: "unsure", date: "", note: "" }))).toMatchObject({ date: null, note: "" });
  });

  it("lets a date closer than the notice through, and refuses a past one or a blank form", async () => {
    await sent(sam, { date: "2026-12-27" });
    expect(await sendRequest(sam, ask({ date: "2026-12-23" }), NOW)).toMatchObject({ error: { fields: { date: expect.any(String) } } });
    expect(await sendRequest(sam, ask({ what: " ", audience: "", date: "" }), NOW)).toMatchObject({ error: { fields: { what: expect.any(String), audience: expect.any(String), date: expect.any(String) } } });
    expect(await count("communication_request")).toBe(1);
  });

  it("can be changed and taken back until answered, by nobody else", async () => {
    const id = await sent();
    const was = await own(id);
    expect(await changeRequest(sam, id, was.stamp, ask({ what: "Fall Festival" }), NOW)).toMatchObject({ ok: true });
    expect((await own(id)).what).toBe("Fall Festival");
    // The page they had open is out of date now.
    expect(await changeRequest(sam, id, was.stamp, ask(), NOW)).toMatchObject(failed("conflict", REQUEST_CHANGED));
    expect(await takeBackRequest(sam, id, (await own(id)).stamp)).toMatchObject({ ok: true });
    expect(await count("communication_request")).toBe(0);
  });
});

describe("only one's own", () => {
  it("is all a person reads and changes, with or without manage access asking as themselves", async () => {
    const id = await sent();
    const stamp = (await own(id)).stamp;
    for (const actor of [riley, lead, admin]) {
      expect(await listMyRequests(actor)).toEqual([]);
      expect(await listUnseenAnswers(actor)).toEqual([]);
      expect((await getAskForm(actor, id, NOW)).request).toBeNull();
      expect(await changeRequest(actor, id, stamp, ask({ what: "Mine now" }), NOW)).toMatchObject(failed("not_found", REQUEST_GONE));
      expect(await takeBackRequest(actor, id, stamp)).toMatchObject(failed("not_found", REQUEST_GONE));
    }
    expect((await own(id)).what).toBe("Trunk or Treat");
  });

  it("cannot be marked seen by someone else", async () => {
    const id = await sent();
    await declineRequest(lead, id, (await own(id)).stamp, "The building is closed.");
    const stamp = (await own(id)).stamp;
    await markAnswersSeen(lead, [{ id, stamp }]);
    await markAnswersSeen(riley, [{ id, stamp }]);
    expect(await listUnseenAnswers(sam)).toHaveLength(1);
  });

  it("everyone's are listed and answered only with manage access", async () => {
    const a = await sent();
    await sent(riley, { what: "Game night" });
    expect((await listWaitingRequests(lead, NOW)).requests.map((r) => [r.asker, r.what])).toEqual([
      ["Sam Staff", "Trunk or Treat"],
      ["Riley Fox", "Game night"],
    ]);
    const stamp = (await own(a)).stamp;
    for (const actor of [sam, riley, null]) {
      await expect(listWaitingRequests(actor, NOW)).rejects.toBeInstanceOf(AccessRefusedError);
      await expect(getAddForm(actor, NOW, a)).rejects.toBeInstanceOf(AccessRefusedError);
      expect(await declineRequest(actor, a, stamp, "No")).toMatchObject(failed("forbidden"));
      expect(await addItem(actor, item(), NOW, { id: a, stamp })).toMatchObject(failed("forbidden"));
    }
    expect(await count("communication_item")).toBe(0);
    expect((await own(a)).status).toBe("sent");
  });

  it("is refused while closed, on every read and change, for everyone", async () => {
    const id = await sent();
    const stamp = (await own(id)).stamp;
    await open("nobody");
    const before = await rows();
    for (const actor of [sam, lead, admin, null]) {
      await expect(listMyRequests(actor)).rejects.toBeInstanceOf(AccessRefusedError);
      await expect(listUnseenAnswers(actor)).rejects.toBeInstanceOf(AccessRefusedError);
      await expect(getAskForm(actor, id, NOW)).rejects.toBeInstanceOf(AccessRefusedError);
      await expect(listWaitingRequests(actor, NOW)).rejects.toBeInstanceOf(AccessRefusedError);
      await expect(getAddForm(actor, NOW, id)).rejects.toBeInstanceOf(AccessRefusedError);
      for (const change of [
        () => sendRequest(actor, ask(), NOW),
        () => changeRequest(actor, id, stamp, ask(), NOW),
        () => takeBackRequest(actor, id, stamp),
        () => declineRequest(actor, id, stamp, "No"),
        () => markAnswersSeen(actor, [{ id, stamp }]),
        () => addItem(actor, item(), NOW, { id, stamp }),
      ])
        expect(await change()).toMatchObject(failed("forbidden"));
    }
    expect(await rows()).toEqual(before);
    // Open to admins only: plain staff still get nothing.
    await open("admins");
    await expect(listMyRequests(sam)).rejects.toBeInstanceOf(AccessRefusedError);
    expect(await sendRequest(sam, ask(), NOW)).toMatchObject(failed("forbidden"));
  });

  it("records ids and counts, never the words", async () => {
    const id = await sent();
    await declineRequest(lead, id, (await own(id)).stamp, "The building is closed.");
    const events = JSON.stringify(await auditEvents());
    expect(events).toContain("communication_request.declined");
    for (const words of ["Trunk or Treat", "Families", "Bring candy", "building"]) expect(events).not.toContain(words);
  });
});

describe("answering", () => {
  it("puts it on the plan with everything known, keeping who asked", async () => {
    const id = await sent();
    expect((await getAddForm(lead, NOW, id)).request).toMatchObject({ asker: "Sam Staff", what: "Trunk or Treat", audience: "Families", date: "2027-03-14", note: "Bring candy" });
    const itemId = await put(id);
    expect(await own(id)).toMatchObject({ status: "planned", itemId, unseen: true });
    expect((await getItem(lead, itemId, NOW))!.askedBy).toEqual({ name: "Sam Staff", mine: false });
    expect((await getItem(sam, itemId, NOW))!.askedBy).toEqual({ name: "Sam Staff", mine: true });
    expect((await getItem(riley, itemId, NOW))!.askedBy).toBeNull();
    expect((await getAddForm(lead, NOW, id)).request).toBeNull();
    expect((await listWaitingRequests(lead, NOW)).requests).toEqual([]);
  });

  it("says not this time only with a reason, which the asker reads", async () => {
    const id = await sent();
    const stamp = (await own(id)).stamp;
    expect(await declineRequest(lead, id, stamp, "  ")).toMatchObject({ error: { fields: { reason: expect.any(String) } } });
    expect(await declineRequest(lead, id, stamp, "The building is closed.")).toMatchObject({ ok: true });
    expect(await own(id)).toMatchObject({ status: "declined", reason: "The building is closed.", unseen: true });
  });

  it("is done once when two people answer the same request", async () => {
    const id = await sent();
    const seen = await from(id);
    const results = await Promise.all([
      addItem(lead, item(), NOW, seen),
      addItem(admin, item(), NOW, seen),
      declineRequest(admin, id, seen.stamp, "No room"),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    for (const r of results) if (!r.ok) expect(r.error.message).toBe(ALREADY_ANSWERED);
    expect(await count("communication_item")).toBe((await own(id)).status === "declined" ? 0 : 1);
  });

  it("is refused when the asker changed or took it back meanwhile, adding nothing", async () => {
    const id = await sent();
    const seen = await from(id);
    await changeRequest(sam, id, seen.stamp, ask({ date: "2027-03-21" }), NOW);
    expect(await addItem(lead, item(), NOW, seen)).toMatchObject(failed("conflict", REQUEST_CHANGED));
    expect(await declineRequest(lead, id, seen.stamp, "No")).toMatchObject(failed("conflict", REQUEST_CHANGED));
    await takeBackRequest(sam, id, (await own(id)).stamp);
    expect(await addItem(lead, item(), NOW, seen)).toMatchObject(failed("not_found"));
    expect(await count("communication_item")).toBe(0);
  });

  it("can no longer be changed or taken back once answered", async () => {
    const id = await sent();
    const { stamp } = await own(id);
    await put(id);
    const now = (await own(id)).stamp;
    for (const s of [stamp, now]) {
      expect(await changeRequest(sam, id, s, ask(), NOW)).toMatchObject(failed("conflict", ALREADY_ANSWERED));
      expect(await takeBackRequest(sam, id, s)).toMatchObject(failed("conflict", ALREADY_ANSWERED));
    }
    expect((await getAskForm(sam, id, NOW)).request).toBeNull();
  });
});

describe("seeing the answer", () => {
  it("is remembered, only for the answer that was shown", async () => {
    const id = await sent();
    const itemId = await put(id);
    const shown = await listUnseenAnswers(sam);
    expect(shown.map((r) => r.status)).toEqual(["planned"]);
    await markAnswersSeen(sam, shown);
    expect(await listUnseenAnswers(sam)).toEqual([]);

    // The item is deleted: the request says so, and that is news again.
    const version = (await getItem(lead, itemId, NOW))!.item.version;
    expect(await deleteItem(lead, itemId, version)).toMatchObject({ ok: true });
    expect(await own(id)).toMatchObject({ status: "removed", itemId: null, unseen: true });
    // What was shown before the deletion does not mark it.
    await markAnswersSeen(sam, shown);
    expect(await listUnseenAnswers(sam)).toHaveLength(1);
    await markAnswersSeen(sam, await listUnseenAnswers(sam));
    expect(await listUnseenAnswers(sam)).toEqual([]);
  });

  it("is not news to someone who answered their own", async () => {
    const id = await sent(lead);
    await addItem(lead, item(), NOW, await from(id, lead));
    expect(await listUnseenAnswers(lead)).toEqual([]);
  });
});
