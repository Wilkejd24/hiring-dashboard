// Epic 24, story 24.2: answering.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { undoYes } from "@/data/access/time-off-answering";
import { askForTimeOff, markTimeOffSeen, takeBackAsked } from "@/data/access/time-off-asking";
import { countTimeOffForMenu, getAskForm, getMyTimeOff, getTimeOffHome } from "@/data/access/time-off-views";
import { getLeftTimeOff, getTimeOffSetup, saveTimeOffSetup } from "@/data/access/time-off-setup";
import { setAfterResponseForTests } from "@/data/http/after-response";
import { NOW, NOTE, WHY, unwrap, input, ask, yes, no, waitingFor, setActive, rowOf, setUp, makePeople, avery, marlow, robin, indra, otherAdmin } from "./time-off-people";


beforeEach(makePeople);
afterEach(() => setAfterResponseForTests(null));

describe("answering", () => {
  beforeEach(setUp);

  it("another person's request isn't there, for an admin who does not approve too", async () => {
    const r = await ask(robin, "2027-07-12", "2027-07-16", { note: NOTE });
    for (const who of [otherAdmin, marlow, indra]) {
      expect(await getTimeOffHome(who, NOW)).toBeNull();
      const there = await yes(who, r);
      expect(there).toMatchObject({ ok: false, error: { code: "not_found" } });
      expect(await yes(who, { id: "0193e0a0-0000-7000-8000-0000000000a4", stamp: r.stamp })).toEqual(there);
      expect(await takeBackAsked(who, r.id, r.stamp)).toMatchObject({ ok: false, error: { code: "not_found" } });
      expect(await markTimeOffSeen(who, r.id, r.stamp)).toMatchObject({ ok: false, error: { code: "not_found" } });
      expect(await countTimeOffForMenu(who)).toBe(0);
    }
    expect((await waitingFor(avery))[0]).toMatchObject({ name: "Robin Hale", note: NOTE });
  });

  it("nobody answers their own: the approver's are a yes already, everyone else's wait for the approver", async () => {
    const a = await ask(avery, "2027-07-20");
    const m = await ask(marlow, "2027-07-21");
    expect([a.to, a.agreed, m.to, m.agreed]).toEqual([null, true, "Avery", false]);
    expect(await yes(avery, a)).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await yes(marlow, m)).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect((await yes(avery, m)).ok).toBe(true);
  });

  it("the person sees the answer until they put it away; a no needs its line", async () => {
    const r = await ask(robin, "2027-07-12", "2027-07-16");
    expect(await no(avery, r, "  ")).toMatchObject({ ok: false, error: { fields: { reason: expect.any(String) } } });
    const said = unwrap(await no(avery, r));
    const [news] = (await getTimeOffHome(robin, NOW))!.news;
    expect(news).toMatchObject({ state: "no", reason: WHY, by: "Avery", unseen: true });
    expect(await undoYes(avery, r.id, said.stamp, NOW)).toMatchObject({ ok: false });
    unwrap(await markTimeOffSeen(robin, r.id, news!.stamp));
    expect(await getTimeOffHome(robin, NOW)).toBeNull();
    // The days are free to ask for again.
    expect((await askForTimeOff(robin, input("2027-07-12"), NOW)).ok).toBe(true);
  });

  it("two answers at once: the first counts, the second is told", async () => {
    const r = await ask(robin, "2027-07-12");
    const both = await Promise.all([yes(avery, r), no(avery, r)]);
    expect(both.filter((x) => x.ok)).toHaveLength(1);
    expect(both.find((x) => !x.ok)).toMatchObject({ error: { code: "conflict", message: "Someone has already answered this. Reload the page." } });
  });

  it("an answer and a taking back at once are settled one after the other", async () => {
    for (let i = 0; i < 5; i++) {
      const r = await ask(robin, `2027-08-0${i + 1}`);
      const [answer, back] = await Promise.all([yes(avery, r), takeBackAsked(robin, r.id, r.stamp)]);
      expect([answer.ok, back.ok].filter(Boolean)).toHaveLength(1);
      expect((await rowOf(r.id))?.state).toBe(answer.ok ? "yes" : undefined);
    }
  });

  it("a request made while the approver is off waits for the approver", async () => {
    await ask(avery, "2027-07-06");
    const r = await ask(robin, "2027-07-12", "2027-07-12", { note: NOTE });
    expect(r.to).toBe("Avery");
    expect((await waitingFor(avery)).map((x) => x.id)).toEqual([r.id]);
    expect(await waitingFor(marlow)).toEqual([]);
    expect((await getMyTimeOff(robin, null, NOW))!.coming[0]!.line).toBe("Waiting for Avery");
  });

  it("with the approver deactivated requests wait, and an admin is told", async () => {
    const r = await ask(robin, "2027-07-12");
    await setActive(avery, false);
    expect((await getMyTimeOff(robin, null, NOW))!.coming[0]!.line).toBe("Waiting until someone is chosen to answer");
    expect(await askForTimeOff(robin, input("2027-07-20"), NOW)).toMatchObject({ ok: true, data: { to: null } });
    expect(await getTimeOffSetup(otherAdmin)).toMatchObject({ approver: { active: false } });
    expect(await getLeftTimeOff(otherAdmin, avery.userId)).toEqual({ approver: true, waiting: 0 });
    unwrap(await saveTimeOffSetup(otherAdmin, { approverId: indra.userId }));
    expect((await waitingFor(indra)).map((x) => x.id)).toContain(r.id);
    expect(await waitingFor(indra)).toHaveLength(2);
  });

  it("a deactivated person's request is out of the way, and back if they are", async () => {
    await ask(robin, "2027-07-12");
    await setActive(robin, false);
    expect(await getTimeOffHome(avery, NOW)).toBeNull();
    expect(await countTimeOffForMenu(avery)).toBe(0);
    expect((await getAskForm(indra, NOW)).others).toEqual([]);
    expect(await getLeftTimeOff(otherAdmin, robin.userId)).toEqual({ approver: false, waiting: 1 });
    await setActive(robin, true);
    expect(await waitingFor(avery)).toHaveLength(1);
  });

  it("Undo is for whoever said yes, once, and for a few minutes", async () => {
    const r = await ask(robin, "2027-07-12");
    const said = unwrap(await yes(avery, r));
    expect(await undoYes(marlow, r.id, said.stamp)).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await undoYes(avery, r.id, said.stamp, new Date(Date.now() + 6 * 60_000))).toMatchObject({ ok: false, error: { code: "conflict" } });
    const undone = unwrap(await undoYes(avery, r.id, said.stamp, new Date()));
    expect(await undoYes(avery, r.id, said.stamp, new Date())).toMatchObject({ ok: false });
    expect(await rowOf(r.id)).toMatchObject({ state: "asked", answeredBy: null });
    expect((await yes(avery, undone)).ok).toBe(true);
  });
});
