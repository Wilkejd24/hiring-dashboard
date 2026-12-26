// Epic 24, story 24.4: other days after a yes, cancelling, and adding for someone.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { addTimeOff, correctAdded, removeAdded } from "@/data/access/time-off-adding";
import { cancelTimeOff, changeYes, markCancelSeen } from "@/data/access/time-off-after-yes";
import { undoYes } from "@/data/access/time-off-answering";
import { changeAsked, takeBackAsked } from "@/data/access/time-off-asking";
import { getTimeOffHome } from "@/data/access/time-off-views";
import { setAfterResponseForTests } from "@/data/http/after-response";
import { timeOff } from "@/data/time-off/schema";
import { auditEvents, ownerDb, readEmails } from "./helpers";
import { NOW, NOTE, input, unwrap, ask, yes, no, waitingFor, rowOf, setUp, runLater, dropLater, makePeople, avery, marlow, robin, indra, otherAdmin } from "./time-off-people";

beforeEach(async () => {
  await makePeople();
  await setUp();
});
afterEach(() => setAfterResponseForTests(null));

const state = async (id: string) => (await rowOf(id))!.state;
/** Robin with a yes for July 12 to 16. */
const agreed = async () => {
  const asked = await ask(robin, "2027-07-12", "2027-07-16");
  const answered = unwrap(await yes(avery, asked));
  return { id: asked.id, stamp: answered.stamp };
};
const other = async (old: { id: string; stamp: string }, first = "2027-07-19", last = "2027-07-23") => unwrap(await changeYes(robin, old.id, old.stamp, input(first, last), NOW));
const offDays = async () => (await getTimeOffHome(indra, NOW))!.off.coming.map((r) => r.line);

describe("other days", () => {
  it("the old ones stand until the yes, then give way together", async () => {
    const old = await agreed();
    const next = await other(old);
    expect(await offDays()).toEqual(["Mon, July 12 to Fri, July 16"]);
    expect((await waitingFor(avery))[0]).toMatchObject({ instead: { first: "2027-07-12", last: "2027-07-16" } });
    unwrap(await yes(avery, next));
    expect(await offDays()).toEqual(["Mon, July 19 to Fri, July 23"]);
    expect([await state(old.id), await state(next.id)]).toEqual(["cancelled", "yes"]);
    // Replaced, not cancelled: nobody is told of a cancellation.
    expect((await getTimeOffHome(avery, NOW))?.cancelled ?? []).toEqual([]);
    expect((await auditEvents()).find((e) => e.action === "time_off.change_asked")!.details).toEqual({ replaces: old.id });
  });

  it("after a no the old ones stand", async () => {
    const old = await agreed();
    unwrap(await no(avery, await other(old)));
    expect(await state(old.id)).toBe("yes");
    expect((await getTimeOffHome(robin, NOW))!.news.find((n) => n.state === "no")!.instead).toMatchObject({ first: "2027-07-12" });
  });

  it("may overlap the days they replace, and nothing else", async () => {
    const old = await agreed();
    await ask(robin, "2027-07-22");
    expect(await changeYes(robin, old.id, old.stamp, input("2027-07-20", "2027-07-23"), NOW)).toMatchObject({ ok: false, error: { fields: { days: "You already asked for Thursday, July 22." } } });
    expect(await changeYes(robin, old.id, old.stamp, input("2027-07-12", "2027-07-16"), NOW)).toMatchObject({ ok: false, error: { fields: { days: "Those are the days you have now." } } });
    unwrap(await changeYes(robin, old.id, old.stamp, input("2027-07-14", "2027-07-20"), NOW));
  });

  it("asked twice before an answer leaves one request, and an answer to the first is refused", async () => {
    const old = await agreed();
    const first = await other(old);
    const second = await other(old, "2027-07-26", "2027-07-27");
    expect(second.id).toBe(first.id);
    expect(await ownerDb().$count(timeOff)).toBe(2);
    expect(await yes(avery, first)).toMatchObject({ ok: false, error: { code: "conflict" } });
    // Changed from its own row too, it still replaces the same days, and they are not in its way.
    const third = unwrap(await changeAsked(robin, second.id, second.stamp, input("2027-07-16", "2027-07-19"), NOW));
    unwrap(await yes(avery, third));
    expect(await state(old.id)).toBe("cancelled");
  });

  it("taken back, leaves the old ones as they were", async () => {
    const old = await agreed();
    const next = await other(old);
    unwrap(await takeBackAsked(robin, next.id, next.stamp));
    expect(await state(old.id)).toBe("yes");
  });

  it("answered after the old ones were cancelled, is a request of its own", async () => {
    const old = await agreed();
    const next = await other(old);
    unwrap(await cancelTimeOff(robin, old.id, old.stamp, NOW));
    expect((await rowOf(next.id))!.replaces).toBeNull();
    // As the approver saw it before the cancellation.
    const answered = unwrap(await yes(avery, next));
    unwrap(await undoYes(avery, next.id, answered.stamp));
    expect([await state(old.id), await state(next.id)]).toEqual(["cancelled", "asked"]);
  });

  it("Undo of the yes brings the old ones back", async () => {
    const old = await agreed();
    const next = await other(old);
    const answered = unwrap(await yes(avery, next));
    unwrap(await undoYes(avery, next.id, answered.stamp));
    expect([await state(old.id), await state(next.id)]).toEqual(["yes", "asked"]);
    expect(await offDays()).toEqual(["Mon, July 12 to Fri, July 16"]);
    unwrap(await yes(avery, (await waitingFor(avery))[0]!));
    expect(await state(old.id)).toBe("cancelled");
  });

  it("Undo is refused once something else has the old days, or yet other days were asked for", async () => {
    const old = await agreed();
    const next = await other(old);
    const answered = unwrap(await yes(avery, next));
    await ask(robin, "2027-07-13");
    expect(await undoYes(avery, next.id, answered.stamp)).toMatchObject({ ok: false, error: { code: "conflict" } });
    expect([await state(old.id), await state(next.id)]).toEqual(["cancelled", "yes"]);
    const more = await other({ id: next.id, stamp: answered.stamp }, "2027-07-28", "2027-07-28");
    expect(await undoYes(avery, next.id, answered.stamp)).toMatchObject({ ok: false, error: { code: "conflict" } });
    expect((await rowOf(more.id))!.replaces).toBe(next.id);
  });

  it("is for one's own yes that is not over", async () => {
    const old = await agreed();
    expect(await changeYes(indra, old.id, old.stamp, input("2027-07-19"), NOW)).toMatchObject({ ok: false, error: { code: "not_found" } });
    const later = new Date("2027-07-19T17:00:00Z");
    expect(await changeYes(robin, old.id, old.stamp, input("2027-07-26"), later)).toMatchObject({ ok: false, error: { code: "conflict" } });
    expect(await cancelTimeOff(robin, old.id, old.stamp, later)).toMatchObject({ ok: false, error: { code: "conflict" } });
  });

  it("sends the request email and no other", async () => {
    const old = await agreed();
    dropLater();
    await other(old);
    await runLater();
    expect((await readEmails()).filter((m) => /time off/i.test(m.subject)).map((m) => m.subject)).toEqual(["You have a time off request"]);
  });
});

describe("cancelling", () => {
  it("leaves Who's off at once, and tells whoever said yes until they put it away", async () => {
    const old = await agreed();
    dropLater();
    unwrap(await cancelTimeOff(robin, old.id, old.stamp, NOW));
    await runLater();
    expect(await getTimeOffHome(indra, NOW)).toBeNull();
    expect((await getTimeOffHome(avery, NOW))!.cancelled).toMatchObject([{ name: "Robin Hale", first: "2027-07-12" }]);
    expect((await getTimeOffHome(marlow, NOW))?.cancelled ?? []).toEqual([]);
    expect(await markCancelSeen(marlow, old.id)).toMatchObject({ ok: false });
    unwrap(await markCancelSeen(avery, old.id));
    expect((await getTimeOffHome(avery, NOW))?.cancelled ?? []).toEqual([]);
    expect((await readEmails()).filter((m) => /time off/i.test(m.subject))).toEqual([]);
    expect((await auditEvents()).filter((e) => e.action === "time_off.cancelled").map((e) => e.recordId)).toEqual([old.id]);
  });

  it("at the same moment as a yes to other days, ends one way or the other", async () => {
    const old = await agreed();
    const next = await other(old);
    const [cancelled, answered] = await Promise.all([cancelTimeOff(robin, old.id, old.stamp, NOW), yes(avery, next)]);
    expect(answered.ok).toBe(true);
    expect([await state(old.id), await state(next.id)]).toEqual(["cancelled", "yes"]);
    expect((await rowOf(next.id))!.replaces).toBe(cancelled.ok ? null : old.id);
  });
});

describe("adding for someone", () => {
  const day = (first: string, last = first) => ({ first, last, part: "all" as const });

  it("counts as a yes the person sees, for days past too, with no email", async () => {
    dropLater();
    const added = unwrap(await addTimeOff(avery, indra.userId, day("2027-03-01"), NOW));
    await runLater();
    expect(await rowOf(added.id)).toMatchObject({ state: "yes", addedBy: avery.userId, answeredBy: avery.userId });
    expect((await getTimeOffHome(indra, NOW))!.news).toMatchObject([{ added: true, by: "Avery", first: "2027-03-01" }]);
    expect((await readEmails()).filter((m) => /time off/i.test(m.subject))).toEqual([]);
    expect((await auditEvents()).find((e) => e.action === "time_off.added")).toMatchObject({ recordId: added.id, details: { personId: indra.userId } });
  });

  it("is for the approver, and for themselves only for days that have begun", async () => {
    for (const who of [robin, marlow, otherAdmin]) expect(await addTimeOff(who, indra.userId, day("2027-07-08"), NOW)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    for (const first of ["2027-07-06", "2027-07-08"]) expect(await addTimeOff(avery, avery.userId, day(first), NOW)).toMatchObject({ ok: false, error: { fields: { days: "For today or later, use Add my time off." } } });
    expect(await ownerDb().$count(timeOff)).toBe(0);
  });

  it("is refused over days the person already has or asked for", async () => {
    await ask(robin, "2027-07-12", "2027-07-13", { note: NOTE });
    expect(await addTimeOff(avery, robin.userId, day("2027-07-13"), NOW)).toMatchObject({ ok: false, error: { fields: { days: "Robin already asked for July 12 to 13." } } });
    unwrap(await addTimeOff(avery, robin.userId, day("2027-07-20"), NOW));
    expect(await addTimeOff(avery, robin.userId, day("2027-07-20"), NOW)).toMatchObject({ ok: false, error: { fields: { days: "Robin already has Tuesday, July 20 off." } } });
  });

  it("twice at once leaves one", async () => {
    const both = await Promise.all([addTimeOff(avery, robin.userId, day("2027-07-20"), NOW), addTimeOff(avery, robin.userId, day("2027-07-20"), NOW)]);
    expect(both.map((r) => r.ok).sort()).toEqual([false, true]);
  });

  it("can be corrected and removed by the approver, and has no Undo of a yes", async () => {
    const added = unwrap(await addTimeOff(avery, robin.userId, day("2027-07-20"), NOW));
    const stamp = (await rowOf(added.id))!.updatedAt.toISOString();
    expect(await undoYes(avery, added.id, stamp)).toMatchObject({ ok: false });
    for (const who of [robin, marlow, otherAdmin]) expect((await removeAdded(who, added.id, stamp)).ok).toBe(false);
    unwrap(await correctAdded(avery, added.id, stamp, day("2027-07-20", "2027-07-21"), NOW));
    expect(await removeAdded(avery, added.id, stamp)).toMatchObject({ ok: false, error: { code: "conflict" } });
    unwrap(await removeAdded(avery, added.id, (await rowOf(added.id))!.updatedAt.toISOString()));
    expect(await state(added.id)).toBe("cancelled");
    expect((await getTimeOffHome(avery, NOW))?.cancelled ?? []).toEqual([]);
  });

  it("asked for by the person, cannot be corrected or removed by anyone else", async () => {
    const old = await agreed();
    expect(await removeAdded(avery, old.id, old.stamp)).toMatchObject({ ok: false, error: { code: "not_found" } });
  });
});
