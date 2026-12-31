// Asking for a communication and answering it.

import { describe, expect, it } from "vitest";
import { AccessRefusedError } from "@/data/access";
import { changeRequest, sendRequest, takeBackRequest } from "@/data/access/communications-asking";
import {
  ALREADY_ANSWERED,
  declineRequest,
  getAskForm,
  listMyRequests,
  listUnseenAnswers,
  markAnswersSeen,
  REQUEST_CHANGED,
  REQUEST_GONE,
} from "@/data/access/communications-requests";
import { listWaitingRequests } from "@/data/access/communications-waiting";
import { getItem } from "@/data/access/communications";
import { getRequest, listAllJobs, listDoneThisMonth, listMyJobs, sayYes, setJobDone } from "@/data/access/communications-answers";
import { askTheAsker, settleChange, writeBack } from "@/data/access/communications-talk";
import { auditEvents } from "./helpers";
import { NOW, admin, lead, sam, riley, open, ask, sent, own, yes, put, rows, count, failed, setUpFile } from "./communication-requests-setup";

setUpFile();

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
