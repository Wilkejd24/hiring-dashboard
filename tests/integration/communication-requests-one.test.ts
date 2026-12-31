// Seeing the answer, the form, one request and asking back.

import { describe, expect, it } from "vitest";
import { sendRequest } from "@/data/access/communications-asking";
import { declineRequest, getAskForm, listMyRequests, listUnseenAnswers, markAnswersSeen, REQUEST_GONE } from "@/data/access/communications-requests";
import { listWaitingRequests } from "@/data/access/communications-waiting";
import { deleteItem, getAddForm, getItem } from "@/data/access/communications";
import { getRequest, sayYes } from "@/data/access/communications-answers";
import { askTheAsker, settleChange, writeBack } from "@/data/access/communications-talk";
import type { RequestInput } from "@/data/communications/model";
import { blankAnswers, type Answers } from "@/data/communications/request";
import { NOW, PLACES, lead, sam, riley, TELL, ALL, ask, sent, own, yes, put, count, failed, setUpFile } from "./communication-requests-setup";

setUpFile();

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
    expect(Object.keys((missing as { error: { fields: object } }).error.fields).sort()).toEqual(["about", "action", "pieces", "video", "videoKind", "why"]);
    const id = await sent(sam, { answers: { ...TELL, text: { ...TELL.text, about: "Not asked for", tellFrom: "2027-02-20" }, lists: { pieces: ["slides"] } } });
    const kept = (await own(id)).answers;
    expect(kept).toMatchObject({ needs: ["tell"], time: "5:00 PM", place: "Parking lot", text: { why: "Free candy", tellFrom: "2027-02-20" }, lists: {} });
    expect(kept.text).not.toHaveProperty("about");
  });

  it("asks for a day of its own only when there is no event, and for up to three words", async () => {
    const sign: Partial<Answers> = { needs: ["design"], text: { about: "New families" }, lists: { pieces: ["sign"] } };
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
