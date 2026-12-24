// Story 19.12: a module's reads share one transaction. The access log must not be able to tell. Everyone here is made up.
import { beforeEach, describe, expect, it } from "vitest";
import { inOneTransaction, isAccessRefused, withAccess, type Through, type UserActor } from "@/src/access";
import { listMyJobs } from "@/src/access/communication-answers";
import { listUnseenAnswers, listWaitingRequests, sendRequest } from "@/src/access/communication-requests";
import { getToDo } from "@/src/access/communications";
import { listMyDrafts } from "@/src/access/communications-design";
import { setCommunicationsOpenTo } from "@/src/access/communications-settings";
import { setUserActive } from "@/src/access/users";
import { blankAnswers } from "@/src/communications/request";
import { actorFor, addUser, auditEvents, resetDatabase } from "./helpers";

const NOW = new Date("2026-12-10T15:00:00Z");
let admin: UserActor, sam: UserActor;

beforeEach(async () => {
  await resetDatabase();
  admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  sam = actorFor(await addUser({ email: "sam@example.org", name: "Sam Staff", appRole: "staff" }));
});
  await setFinanceAccess(admin, money.id, true);
  fin = actorFor({ ...money, financeAccess: true });
});

async function open() {
  await setCommunicationsOpenTo(admin, "everyone");
  await sendRequest(sam, { what: "Made-up supper", audience: "Families", when: "date", date: "2027-02-01", note: "", answers: { ...blankAnswers(), needs: ["tell"], text: { why: "Food", action: "Come" } }, askedBy: "" });
}

/** The rows written from here on, without their ids and times. */
async function logged(run: () => Promise<unknown>) {
  const before = (await auditEvents()).length;
  await run().catch((error) => {
    if (!isAccessRefused(error)) throw error;
  });
  return (await auditEvents())
    .slice(before)
    .map((e) => ({ actorUserId: e.actorUserId, action: e.action, outcome: e.outcome, recordType: e.recordType, recordId: e.recordId, details: e.details }))
    .sort((a, b) => a.action.localeCompare(b.action));
}

const reads = (actor: UserActor) => [
  (through?: Through) => listWaitingRequests(actor, NOW, through),
  (through?: Through) => getToDo(actor, NOW, through),
  (through?: Through) => listUnseenAnswers(actor, through),
  (through?: Through) => listMyJobs(actor, NOW, through),
  (through?: Through) => listMyDrafts(actor, through),
];

const settle = (actor: UserActor, through?: Through) => Promise.allSettled(reads(actor).map((read) => read(through)));
const answers = (done: PromiseSettledResult<unknown>[]) => done.map((d) => (d.status === "fulfilled" ? d.value : String(d.reason)));

async function same(actor: UserActor) {
  let alone: unknown, together: unknown;
  const rowsAlone = await logged(async () => (alone = answers(await settle(actor))));
  const rowsTogether = await logged(async () => (together = answers(await inOneTransaction((one) => settle(actor, one)))));
  expect(together).toEqual(alone);
  expect(rowsTogether).toEqual(rowsAlone);
  return rowsTogether;
}

describe("a module's reads in one transaction (story 19.12)", () => {
  it("gives the same answers and writes the same rows as each read alone", async () => {
    await open();
    for (const actor of [admin, sam]) {
      const rows = await same(actor);
      expect(rows.some((r) => r.outcome === "allowed")).toBe(true);
    }
    // Sam does not hold communications.manage: refused and recorded, the rest untouched.
    expect((await same(sam)).filter((r) => r.outcome === "refused").map((r) => r.action)).toEqual(["communication_plan.to_do_viewed", "communication_request.waiting_listed"]);
  });

  it("records a closed module's refusals as ever", async () => {
    const rows = await same(sam);
    expect(rows.map((r) => r.outcome)).toContain("refused");
  });

  it("refuses someone deactivated since the request began", async () => {
    await open();
    await setUserActive(admin, sam.userId, false);
    const rows = await same(sam);
    expect(rows.every((r) => r.outcome === "refused")).toBe(true);
  });

  it("keeps the other reads' rows when one refusal is thrown on", async () => {
    await open();
    const rows = await logged(() => inOneTransaction((one) => Promise.all([getToDo(sam, NOW, one), listUnseenAnswers(sam, one)])));
    expect(rows.map((r) => [r.action, r.outcome])).toEqual([
      ["communication_plan.to_do_viewed", "refused"],
      ["communication_request.answers_listed", "allowed"],
    ]);
  });

  it("gives nothing back and writes no allowed row when a read breaks, even if the break is swallowed", async () => {
    await open();
    const broken = (through: Through) => withAccess<boolean>(sam, { permission: "communications.view", action: "made_up.viewed", record: { type: "made_up" } }, async () => Promise.reject(new Error("broke")), through);
    for (const swallow of [false, true]) {
      const rows = await logged(async () => {
        await expect(
          inOneTransaction((one) => {
            const all = Promise.all([listUnseenAnswers(sam, one), broken(one), listMyJobs(sam, NOW, one)]);
            return swallow ? all.catch(() => "swallowed") : all;
          }),
        ).rejects.toThrow("broke");
      });
      expect(rows).toEqual([]);
    }
  });
});
