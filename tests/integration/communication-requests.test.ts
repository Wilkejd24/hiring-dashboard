// Stories 22.3, 22.5 and 22.6: requests, their answers and what is made for them, through the data access layer. Every person and event is made up.
import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { AccessRefusedError, type UserActor } from "@/data/access";
import {
  ALREADY_ANSWERED,
  changeRequest,
  countRequestsForMenu,
  declineRequest,
  getAskForm,
  listMyRequests,
  listUnseenAnswers,
  markAnswersSeen,
  REQUEST_CHANGED,
  REQUEST_GONE,
  sendRequest,
  takeBackRequest,
} from "@/data/access/communication-requests";
import { listWaitingRequests } from "@/data/access/communication-waiting";
import { deleteItem, getAddForm, getItem } from "@/data/access/communications";
import { askTheAsker, getRequest, listAllJobs, listDoneThisMonth, listMyJobs, sayYes, setJobDone, settleChange, writeBack, type YesInput } from "@/data/access/communication-answers";
import { getDeadlines, saveDeadlines } from "@/data/access/communications-settings";
import { DEFAULT_DEADLINES, type Deadlines } from "@/data/communications/deadlines";
import type { RequestInput } from "@/data/communications/model";
import { blankAnswers, type Answers } from "@/data/communications/request";
import { actorFor, addUser, auditEvents, giveCommunicationsTo, type OpenTo, ownerDb, resetDatabase, setCommunicationsManager } from "./helpers";

/** A Thursday in church time. */
const NOW = new Date("2026-12-24T18:00:00Z");

let PLACES: string[];
let admin: UserActor, lead: UserActor, sam: UserActor, riley: UserActor;

beforeEach(async () => {
  await resetDatabase();
  admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  sam = actorFor(await addUser({ email: "sam@example.org", name: "Sam Staff", appRole: "staff" }));
  riley = actorFor(await addUser({ email: "riley@example.org", name: "Riley Fox", appRole: "interviewer" }));
  const avery = await addUser({ email: "avery@example.org", name: "Avery Stone", appRole: "staff" });
  await setCommunicationsManager(avery.id, true);
  lead = actorFor({ ...avery, communicationsAccess: true });
  await open();
  // Two places level 4 uses, and one it does not.
  const { places } = await getAddForm(lead, NOW);
  PLACES = places.filter((p) => ["Friday email, coming up", "Lobby slides"].includes(p.name)).map((p) => p.id);
});

async function open(to: OpenTo = "everyone") {
  await giveCommunicationsTo(to);
}
const TELL: Answers = { ...blankAnswers(), needs: ["tell"], time: "5:00 PM", place: "Parking lot", text: { why: "Free candy", action: "Bring a friend" } };
const ALL: Answers = {
  ...TELL,
  needs: ["tell", "design", "signup"],
  text: { ...TELL.text, size: "event", made: "A slide and a flyer", seen: "Neighbors, feel welcome", askThem: "Name" },
  lists: { used: ["Slides"], look: ["Warm"] },
};
const ask = (over: Partial<RequestInput> = {}): RequestInput => ({ what: "Trunk or Treat", audience: "Families", when: "date", date: "2027-03-14", note: "Bring candy", answers: TELL, askedBy: "", ...over });
const sent = async (actor = sam, over: Partial<RequestInput> = {}) => {
  const result = await sendRequest(actor, ask(over), NOW);
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.data.id;
};
const own = async (id: string, actor = sam) => (await listMyRequests(actor)).find((r) => r.id === id)!;
const yes = (over: Partial<YesInput> = {}): YesInput => ({ level: 4, placeIds: PLACES, when: "event", date: "", weeks: "", jobs: [], line: "", ...over });
const put = async (id: string, over: Partial<YesInput> = {}, actor = sam) => {
  const result = await sayYes(lead, id, (await own(id, actor)).stamp, yes(over), NOW);
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return (await own(id, actor)).itemId!;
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
      expect(await declineRequest(actor, a, stamp, "No")).toMatchObject(failed("forbidden"));
      expect(await sayYes(actor, a, stamp, yes(), NOW)).toMatchObject(failed("forbidden"));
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
      await expect(getRequest(actor, id, NOW)).rejects.toBeInstanceOf(AccessRefusedError);
      if (actor) expect((await listMyJobs(actor, NOW)).jobs).toEqual([]);
      else await expect(listMyJobs(actor, NOW)).rejects.toBeInstanceOf(AccessRefusedError);
      await expect(listAllJobs(actor, NOW)).rejects.toBeInstanceOf(AccessRefusedError);
      await expect(listDoneThisMonth(actor, NOW)).rejects.toBeInstanceOf(AccessRefusedError);
      for (const change of [
        () => sendRequest(actor, ask(), NOW),
        () => changeRequest(actor, id, stamp, ask(), NOW),
        () => takeBackRequest(actor, id, stamp),
        () => declineRequest(actor, id, stamp, "No"),
        () => markAnswersSeen(actor, [{ id, stamp }]),
        () => sayYes(actor, id, stamp, yes(), NOW),
        () => askTheAsker(actor, id, stamp, "Where?"),
        () => writeBack(actor, id, stamp, "There"),
        () => settleChange(actor, id, stamp, ""),
        () => setJobDone(actor, id, { done: true, link: "" }),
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
    const itemId = await put(id);
    expect(await own(id)).toMatchObject({ status: "planned", itemId, unseen: true });
    expect((await getItem(lead, itemId, NOW))!.askedBy).toEqual({ name: "Sam Staff", mine: false, requestId: id });
    expect((await getItem(sam, itemId, NOW))!.askedBy).toEqual({ name: "Sam Staff", mine: true, requestId: id });
    expect((await getItem(riley, itemId, NOW))!.askedBy).toBeNull();
    expect((await getRequest(lead, id, NOW))!.answering).toBeNull();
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
    const seen = { stamp: (await own(id)).stamp };
    const results = await Promise.all([
      sayYes(lead, id, seen.stamp, yes(), NOW),
      sayYes(admin, id, seen.stamp, yes(), NOW),
      declineRequest(admin, id, seen.stamp, "No room"),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    for (const r of results) if (!r.ok) expect(r.error.message).toBe(ALREADY_ANSWERED);
    expect(await count("communication_item")).toBe((await own(id)).status === "declined" ? 0 : 1);
  });

  it("is refused when the asker changed or took it back meanwhile, adding nothing", async () => {
    const id = await sent();
    const seen = { stamp: (await own(id)).stamp };
    await changeRequest(sam, id, seen.stamp, ask({ date: "2027-03-21" }), NOW);
    expect(await sayYes(lead, id, seen.stamp, yes(), NOW)).toMatchObject(failed("conflict", REQUEST_CHANGED));
    expect(await declineRequest(lead, id, seen.stamp, "No")).toMatchObject(failed("conflict", REQUEST_CHANGED));
    await takeBackRequest(sam, id, (await own(id)).stamp);
    expect(await sayYes(lead, id, seen.stamp, yes(), NOW)).toMatchObject(failed("not_found"));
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
    await put(id, {}, lead);
    expect(await listUnseenAnswers(lead)).toEqual([]);
  });
});

describe("the form", () => {
  const withAnswers = (answers: Partial<Answers>, over: Partial<RequestInput> = {}) => sendRequest(sam, ask({ answers: { ...blankAnswers(), ...answers }, ...over }), NOW);

  it("asks only what goes with what was picked, and keeps only that", async () => {
    expect(await withAnswers({})).toMatchObject({ error: { fields: { needs: expect.any(String) } } });
    const missing = await withAnswers({ needs: ["tell", "design", "video"] });
    expect(Object.keys((missing as { error: { fields: object } }).error.fields).sort()).toEqual(["action", "made", "seen", "size", "used", "video", "videoKind", "why"]);
    const id = await sent(sam, { answers: { ...TELL, text: { ...TELL.text, made: "Not asked for", tellFrom: "2027-02-20" }, lists: { used: ["Slides"] } } });
    const kept = (await own(id)).answers;
    expect(kept).toMatchObject({ needs: ["tell"], time: "5:00 PM", place: "Parking lot", text: { why: "Free candy", tellFrom: "2027-02-20" }, lists: {} });
    expect(kept.text).not.toHaveProperty("made");
  });

  it("asks for a day of its own only when there is no event, and for up to three words", async () => {
    const sign: Partial<Answers> = { needs: ["design"], text: { size: "event", made: "A sign", seen: "New families" }, lists: { used: ["Something printed"] } };
    expect(await withAnswers(sign, { when: "none", date: "" })).toMatchObject({ error: { fields: { designBy: expect.any(String) } } });
    expect(await withAnswers(sign, { when: "unsure", date: "" })).toMatchObject({ ok: true });
    expect(await withAnswers({ ...sign, lists: { ...sign.lists, look: ["Warm", "Bold", "Modern", "Simple"] } })).toMatchObject({ error: { fields: { look: expect.any(String) } } });
  });

  it("is written down for someone else only by whoever handles requests", async () => {
    expect(await sendRequest(sam, ask({ askedBy: riley.userId }), NOW)).toMatchObject({ error: { fields: { askedBy: expect.any(String) } } });
    expect(await sendRequest(lead, ask({ askedBy: "0193e0a0-0000-7000-8000-0000000000ff" }), NOW)).toMatchObject({ ok: false });
    const id = await sent(lead, { askedBy: sam.userId }).catch(() => null);
    expect(id).not.toBeNull();
    expect(await listMyRequests(lead)).toEqual([]);
    expect((await listMyRequests(sam)).map((r) => r.id)).toEqual([id]);
    expect((await getAskForm(sam, null, NOW)).people).toEqual([]);
    expect((await getAskForm(lead, null, NOW)).people.length).toBeGreaterThan(1);
  });
});

describe("one request", () => {
  it("is read by the asker, whoever answers, and whoever has a job on it, and by nobody else", async () => {
    const id = await sent(sam, { answers: ALL });
    expect(await getRequest(riley, id, NOW)).toBeNull();
    expect((await getRequest(sam, id, NOW))!.answering).toBeNull();
    expect((await getRequest(lead, id, NOW))!.answering!.people.length).toBeGreaterThan(1);
    expect(await getRequest(lead, "nonsense", NOW)).toBeNull();
    await askTheAsker(lead, id, (await own(id)).stamp, "How many flyers?");
    await writeBack(sam, id, (await own(id)).stamp, "Fifty");
    await put(id, { jobs: [{ kind: "design", ownerId: lead.userId, dueOn: "" }, { kind: "signup", ownerId: riley.userId, dueOn: "2027-02-10" }] });
    // Riley has the sign-up: what was asked, but not what the two said to each other.
    const theirs = (await getRequest(riley, id, NOW))!;
    expect(theirs).toMatchObject({ what: "Trunk or Treat", canManage: false, mine: false, notes: [] });
    expect((await getRequest(sam, id, NOW))!.notes.map((n) => n.body)).toEqual(["How many flyers?", "Fifty"]);
  });

  it("goes only where it was said to, with a line to the asker", async () => {
    const id = await sent();
    const before = (await own(id)).stamp;
    expect(await sayYes(lead, id, before, yes({ level: 0, placeIds: [] }), NOW)).toMatchObject({ error: { fields: { level: expect.any(String), places: expect.any(String) } } });
    expect(await count("communication_item")).toBe(0);
    const { places } = await getAddForm(lead, NOW);
    const social = places.find((p) => p.name === "Social")!.id;
    await put(id, { level: 5, placeIds: [PLACES[0]!, social], line: "Two weeks of email, and social." });
    const seen = (await getRequest(sam, id, NOW))!;
    expect(seen).toMatchObject({ status: "planned", reply: "Two weeks of email, and social.", answeredBy: "Avery Stone", unseen: true });
    expect(seen.places.map((p) => p.name).sort()).toEqual(["Friday email, coming up", "Social"]);
    expect(seen.places.every((p) => p.days.length > 0 && p.days.every((d) => d < "2027-03-14"))).toBe(true);
  });

  it("needs a date from whoever answers when the asker had none", async () => {
    const id = await sent(sam, { when: "unsure", date: "" });
    const { stamp } = await own(id);
    expect(await sayYes(lead, id, stamp, yes(), NOW)).toMatchObject({ error: { fields: { eventDate: expect.any(String) } } });
    expect(await sayYes(lead, id, stamp, yes({ when: "ongoing", date: "2027-01-10", weeks: "3" }), NOW)).toMatchObject({ ok: true });
  });

  it("gets a yes with nothing on the plan when nobody is to be told", async () => {
    const id = await sent(sam, { when: "none", date: "", answers: { ...blankAnswers(), needs: ["other"], text: { other: "Help with a letter" } } });
    const { stamp } = await own(id);
    expect(await sayYes(lead, id, stamp, yes({ placeIds: [] }), NOW)).toMatchObject({ error: { fields: { "other-owner": expect.any(String) } } });
    await put(id, { placeIds: [], jobs: [{ kind: "other", ownerId: lead.userId, dueOn: "" }] });
    expect(await own(id)).toMatchObject({ status: "planned", itemId: null });
    expect(await count("communication_item")).toBe(0);
  });
});

describe("asking back and changes", () => {
  it("waits for the asker, who answers or changes it", async () => {
    const id = await sent();
    const first = (await own(id)).stamp;
    expect(await askTheAsker(sam, id, first, "Me?")).toMatchObject(failed("forbidden"));
    expect(await askTheAsker(lead, id, first, " ")).toMatchObject({ error: { fields: { note: expect.any(String) } } });
    expect(await askTheAsker(lead, id, first, "Inside or outside?")).toMatchObject({ ok: true });
    expect(await own(id)).toMatchObject({ status: "asked", unseen: true });
    expect((await listWaitingRequests(lead, NOW)).requests[0]).toMatchObject({ turn: "asker" });
    const { stamp } = await own(id);
    for (const other of [riley, lead]) expect(await writeBack(other, id, stamp, "Outside")).toMatchObject(failed("not_found", REQUEST_GONE));
    expect(await writeBack(sam, id, stamp, "Outside")).toMatchObject({ ok: true });
    expect((await own(id)).status).toBe("sent");
    expect((await listWaitingRequests(lead, NOW)).requests[0]).toMatchObject({ turn: "answer" });
  });

  it("brings a yes back to us when the date changed, without moving the plan", async () => {
    const id = await sent();
    const itemId = await put(id);
    expect((await listWaitingRequests(lead, NOW)).requests).toEqual([]);
    expect(await writeBack(sam, id, (await own(id)).stamp, "It moved to the 21st")).toMatchObject({ ok: true });
    expect((await listWaitingRequests(lead, NOW)).requests[0]).toMatchObject({ id, turn: "changed" });
    expect((await getItem(lead, itemId, NOW))!.item.eventDate).toBe("2027-03-14");
    await markAnswersSeen(sam, await listUnseenAnswers(sam));
    const { stamp } = await own(id);
    expect(await settleChange(sam, id, stamp, "")).toMatchObject(failed("forbidden"));
    expect(await settleChange(lead, id, stamp, "Moved everything.")).toMatchObject({ ok: true });
    expect((await listWaitingRequests(lead, NOW)).requests).toEqual([]);
    expect(await listUnseenAnswers(sam)).toHaveLength(1);
  });

  it("is refused once it was not this time", async () => {
    const id = await sent();
    await declineRequest(lead, id, (await own(id)).stamp, "No room");
    expect(await writeBack(sam, id, (await own(id)).stamp, "Please")).toMatchObject(failed("conflict"));
  });
});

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
