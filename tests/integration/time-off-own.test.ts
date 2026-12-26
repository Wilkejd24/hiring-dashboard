// Epic 24, story 24.5: the approver's own days are a yes the moment they are put in.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { addTimeOff, correctAdded, getAddForm, removeAdded } from "@/data/access/time-off-adding";
import { cancelTimeOff, changeYes } from "@/data/access/time-off-after-yes";
import { askForTimeOff } from "@/data/access/time-off-asking";
import { getEveryone } from "@/data/access/time-off-everyone";
import { saveTimeOffSetup } from "@/data/access/time-off-setup";
import { countTimeOffForMenu, getAskForm, getMyTimeOff, getTimeOffHome } from "@/data/access/time-off-views";
import { setAfterResponseForTests } from "@/data/http/after-response";
import { timeOff } from "@/data/time-off/schema";
import { auditEvents, ownerDb, readEmails } from "./helpers";
import { NOW, NOTE, input, unwrap, ask, yes, rowOf, setUp, saveOldBackup, runLater, makePeople, avery, marlow, robin, indra, otherAdmin } from "./time-off-people";

beforeEach(async () => {
  await makePeople();
  await setUp();
});
afterEach(() => setAfterResponseForTests(null));

const mine = async () => (await getMyTimeOff(avery, null, NOW))!.coming;
const timeOffEmails = async () => (await readEmails()).filter((m) => /time off/i.test(m.subject));
const day = (first: string, last = first) => ({ first, last, part: "all" as const });

describe("the approver's own", () => {
  it("are a yes at once: no email, nothing to answer, no note, no from", async () => {
    await saveOldBackup(marlow);
    const added = await ask(avery, "2027-07-19", "2027-07-23", { note: NOTE });
    await runLater();
    expect(added).toMatchObject({ agreed: true, to: null });
    expect(await rowOf(added.id)).toMatchObject({ state: "yes", note: "", askedOf: null, answeredBy: avery.userId, addedBy: null });
    expect(await mine()).toMatchObject([{ state: "yes", line: "", by: "", unseen: false }]);
    const home = (await getTimeOffHome(avery, NOW))!;
    expect([home.toAnswer, home.news]).toEqual([[], []]);
    expect(await countTimeOffForMenu(avery)).toBe(0);
    expect(await getTimeOffHome(marlow, NOW).then((h) => h!.toAnswer)).toEqual([]);
    expect(await timeOffEmails()).toEqual([]);
    expect((await auditEvents()).filter((e) => e.action === "time_off.asked").map((e) => e.recordId)).toEqual([added.id]);
    expect((await getAskForm(avery, NOW)).own).toBe(true);
    expect((await getAskForm(robin, NOW)).own).toBe(false);
  });

  it("take the old ones' place at once when changed, and leave at once when cancelled, telling nobody", async () => {
    const old = await ask(avery, "2027-07-12", "2027-07-16");
    const next = unwrap(await changeYes(avery, old.id, old.stamp, input("2027-07-14", "2027-07-20"), NOW));
    expect(next.agreed).toBe(true);
    expect([(await rowOf(old.id))!.state, (await rowOf(next.id))!.state]).toEqual(["cancelled", "yes"]);
    expect((await mine()).map((r) => r.first)).toEqual(["2027-07-14"]);
    unwrap(await cancelTimeOff(avery, next.id, next.stamp, NOW));
    await runLater();
    expect(await mine()).toEqual([]);
    expect((await getTimeOffHome(avery, NOW))?.cancelled ?? []).toEqual([]);
    expect(await timeOffEmails()).toEqual([]);
  });

  it("may not meet other days of their own", async () => {
    await ask(avery, "2027-07-12", "2027-07-16");
    expect(await askForTimeOff(avery, input("2027-07-16"), NOW)).toMatchObject({ ok: false, error: { fields: { days: "You already have July 12 to 16 off." } } });
    expect(await ownerDb().$count(timeOff)).toBe(1);
  });

  it("of days past are added from Add for someone, and can be corrected and removed", async () => {
    expect((await getAddForm(avery, NOW)).people.map((p) => p.id)).toContain(avery.userId);
    const added = unwrap(await addTimeOff(avery, avery.userId, day("2027-03-01"), NOW));
    expect(await rowOf(added.id)).toMatchObject({ state: "yes", addedBy: avery.userId, answeredBy: avery.userId });
    expect((await getTimeOffHome(avery, NOW))?.news ?? []).toEqual([]);
    const stamp = async () => (await rowOf(added.id))!.updatedAt.toISOString();
    expect(await correctAdded(avery, added.id, await stamp(), day("2027-08-02"), NOW)).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    unwrap(await correctAdded(avery, added.id, await stamp(), day("2027-03-02"), NOW));
    expect((await getEveryone(avery, {}, NOW))!.people.find((p) => p.name === "Avery Lane")!.days).toMatchObject([{ first: "2027-03-02", added: true, by: "" }]);
    unwrap(await removeAdded(avery, added.id, await stamp()));
    expect((await rowOf(added.id))!.state).toBe("cancelled");
    expect((await getTimeOffHome(avery, NOW))?.cancelled ?? []).toEqual([]);
  });
});

describe("a new approver with days of their own waiting", () => {
  it("has them as a yes in the same save, a change taking the old days' place", async () => {
    const old = await ask(robin, "2027-07-12", "2027-07-16");
    const answered = unwrap(await yes(avery, old));
    const change = unwrap(await changeYes(robin, old.id, answered.stamp, input("2027-07-19", "2027-07-23"), NOW));
    const one = await ask(robin, "2027-08-02");
    const theirs = await ask(indra, "2027-08-03");
    unwrap(await saveTimeOffSetup(otherAdmin, { approverId: robin.userId }));
    for (const id of [change.id, one.id]) expect(await rowOf(id)).toMatchObject({ state: "yes", askedOf: null, answeredBy: robin.userId });
    expect((await rowOf(old.id))!.state).toBe("cancelled");
    expect(await rowOf(theirs.id)).toMatchObject({ state: "asked", askedOf: robin.userId });
    const home = (await getTimeOffHome(robin, NOW))!;
    expect(home.toAnswer.map((r) => r.id)).toEqual([theirs.id]);
    expect([home.news, home.cancelled]).toEqual([[], []]);
    // As the one before saw it: no longer theirs to answer.
    expect(await yes(avery, one)).toMatchObject({ ok: false, error: { code: "not_found" } });
  });

  it("a request sent at the same moment does not wait with nobody to answer it", async () => {
    for (let i = 0; i < 5; i++) {
      unwrap(await saveTimeOffSetup(otherAdmin, { approverId: avery.userId }));
      const [sent] = await Promise.all([askForTimeOff(robin, input(`2027-09-0${i + 1}`), NOW), saveTimeOffSetup(otherAdmin, { approverId: robin.userId })]);
      expect((await rowOf(unwrap(sent).id))!.state).toBe("yes");
    }
  });
});
