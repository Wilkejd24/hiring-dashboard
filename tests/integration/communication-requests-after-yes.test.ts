// Story 22.15: a question after the yes: asking, writing back, settling, and the date-changed path beside it.

import { describe, expect, it } from "vitest";
import { getRequest } from "@/data/access/communications-answers";
import { countRequestsForMenu, listMyRequests, listUnseenAnswers, markAnswersSeen } from "@/data/access/communications-requests";
import { askAfterYes, settleChange, writeBack } from "@/data/access/communications-talk";
import { listWaitingRequests } from "@/data/access/communications-waiting";
import { getBrief } from "@/data/access/communications-brief";
import { auditEvents } from "./helpers";
import { asked, lead, maker, NOW, other, sam, setUpFile, view } from "./communications-design-setup";

setUpFile();

const refused = (code: string, message?: string) => ({ ok: false, error: { code, ...(message ? { message } : {}) } });
const stamp = async (id: string, who = sam) => (await getRequest(who, id, NOW))!.stamp;

describe("asking after a yes", () => {
  it("keeps the yes, shows on the asker's Home, and their answer waits for whoever handles requests", async () => {
    const id = await asked();
    await markAnswersSeen(sam, [{ id, stamp: await stamp(id) }]);
    expect(await askAfterYes(lead, id, "How many events?")).toMatchObject({ ok: true });
    expect(await view(id, sam)).toMatchObject({ status: "planned", asked: true, changed: false, unseen: true });
    expect(await listUnseenAnswers(sam)).toMatchObject([{ id, status: "planned", asked: true }]);
    expect((await listMyRequests(sam))[0]).toMatchObject({ asked: true });
    expect(await countRequestsForMenu(sam)).toBe(1);
    expect((await listWaitingRequests(lead, NOW)).requests).toEqual([]);

    expect(await writeBack(sam, id, await stamp(id), "About thirty")).toMatchObject({ ok: true });
    expect(await view(id)).toMatchObject({ status: "planned", asked: false, changed: true });
    expect((await listWaitingRequests(lead, NOW)).requests).toMatchObject([{ id, turn: "changed" }]);
    expect(await askAfterYes(lead, id, "And the logo?")).toMatchObject(refused("conflict", "Sam Staff wrote something first. Read it on the request."));
    expect(await settleChange(lead, id, await stamp(id, lead), "Got it.")).toMatchObject({ ok: true });
    expect(await view(id)).toMatchObject({ asked: false, changed: false });
    expect((await view(id)).notes.map((n) => n.body)).toEqual(["How many events?", "About thirty", "Got it."]);
    expect((await auditEvents()).filter((e) => e.action === "communication_request.asked" && e.outcome === "allowed").map((e) => e.details)).toEqual([{}]);
  });

  it("is for whoever handles requests, about someone else's, with words", async () => {
    const id = await asked();
    for (const who of [sam, maker, other, null]) expect(await askAfterYes(who, id, "Which?")).toMatchObject({ ok: false });
    expect(await askAfterYes(lead, id, "  ")).toMatchObject({ error: { fields: { note: expect.any(String) } } });
    const own = await asked(lead);
    expect(await askAfterYes(lead, own, "Which?")).toMatchObject(refused("conflict"));
    expect((await getBrief(lead, id, NOW))!.canAsk).toBe(true);
    expect((await getBrief(lead, own, NOW))!.canAsk).toBe(false);
    expect((await getBrief(maker, id, NOW))!.canAsk).toBe(false);
  });

  it("leaves “the date changed” as it was", async () => {
    const id = await asked();
    expect(await writeBack(sam, id, await stamp(id), "It moved to the 28th")).toMatchObject({ ok: true });
    expect(await view(id)).toMatchObject({ changed: true, asked: false });
    expect(await settleChange(lead, id, await stamp(id, lead), "")).toMatchObject({ ok: true });
    expect((await view(id)).changed).toBe(false);
  });
});
