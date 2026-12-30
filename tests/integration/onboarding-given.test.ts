// Story 26.10: what we gave a new hire.

import { beforeEach, describe, expect, it } from "vitest";
import { completeOnboardingTask, startOnboarding } from "@/data/access/onboarding";
import { addGiven, getGiven, removeGiven, tieAccount, untickOnboardingTask } from "@/data/access/onboarding-given";
import { getOnboarding } from "@/data/access/onboarding-reads";
import { listPossessions, savePossession } from "@/data/access/possessions";
import { deleteApplicationDataTx } from "@/data/hiring/purge-delete";
import type { FitAnswers } from "@/data/hiring/onboarding-fits";
import { onboardingExtra } from "@/data/hiring/schema";
import { STARTING_LIST_ID } from "@/data/hiring/starting-list";
import { getDb } from "@/data/platform/db";
import { actorFor, addUser, auditEvents, ownerDb, resetDatabase } from "./helpers";
import { hiredSomeone, seedStartingList } from "./onboarding-helpers";

const FITS: FitAnswers = { employment: "employee", fullTime: true, pastor: false, needs: ["keys", "computer"] };

async function setup() {
  const { manager, applicationId } = await hiredSomeone();
  const admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  const account = await addUser({ email: "sam@example.org", name: "Sam Rivera", appRole: "interviewer" });
  const other = await addUser({ email: "sam.other@example.org", name: "Sam Rivera", appRole: "interviewer" });
  expect((await startOnboarding(manager, applicationId, { templateId: STARTING_LIST_ID, fits: FITS })).ok).toBe(true);
  const task = async (title: string) => (await getOnboarding(manager, applicationId))!.tasks.find((t) => t.title === title)!;
  const tick = async (title: string, givenNote = "") => expect((await completeOnboardingTask(manager, (await task(title)).id, { givenNote })).ok).toBe(true);
  const row = async (kind: string) => (await getGiven(manager, applicationId))!.rows.find((r) => r.kind === kind)!;
  const has = async (personId: string) => (await listPossessions(admin, personId)).map((l) => `${l.label ?? l.kind}:${l.has ? (l.note ?? "") : "no"}`).sort();
  return { manager, admin, applicationId, account, other, task, tick, row, has };
}

beforeEach(async () => {
  await resetDatabase();
  await seedStartingList();
});

describe("ticking", () => {
  it("fills the record with the note, and unticking takes it back", async () => {
    const { manager, task, tick, row } = await setup();
    expect(await row("keys")).toMatchObject({ done: false });
    await tick("Hand over keys and fob", "2 keys and a fob");
    expect(await row("keys")).toMatchObject({ done: true, note: "2 keys and a fob", byName: "Hana Manager" });
    expect((await untickOnboardingTask(manager, (await task("Hand over keys and fob")).id)).ok).toBe(true);
    expect(await row("keys")).toMatchObject({ done: false, note: null });
    expect((await task("Hand over keys and fob")).state).toBe("open");
  });

  it("only unticks a step that gave something, by whoever may tick it, and logs no note", async () => {
    const { manager, task, tick } = await setup();
    await tick("Share key dates");
    expect((await untickOnboardingTask(manager, (await task("Share key dates")).id)).ok).toBe(false);
    await tick("Hand over keys and fob", "secret-shelf");
    const stranger = actorFor(await addUser({ email: "ivy@example.org", name: "Ivy", appRole: "interviewer" }));
    expect((await untickOnboardingTask(stranger, (await task("Hand over keys and fob")).id)).ok).toBe(false);
    expect(JSON.stringify(await auditEvents())).not.toContain("secret-shelf");
  });
});

describe("naming their portal account", () => {
  it("offers the same email, ties nothing by itself, and moves the record", async () => {
    const { manager, admin, applicationId, account, task, tick, has } = await setup();
    await tick("Hand over keys and fob", "2 keys");
    expect((await addGiven(manager, applicationId, { label: "Projector remote", note: "" })).ok).toBe(true);
    const before = (await getGiven(admin, applicationId))!;
    expect(before.choices!.sameEmailId).toBe(account.id);
    expect(before.account).toBeNull();
    expect(await has(account.id)).toEqual([]);
    // Only a Portal admin is offered accounts, or may name one.
    expect((await getGiven(manager, applicationId))!.choices).toBeNull();
    expect((await tieAccount(manager, applicationId, account.id)).ok).toBe(false);

    expect((await tieAccount(admin, applicationId, account.id)).ok).toBe(true);
    expect(await has(account.id)).toEqual(["Projector remote:", "keys:2 keys"]);
    expect((await task("Invite them to the staff portal and choose their modules")).state).toBe("done");
    // From here the two screens are one record.
    await tick("Hand over the computer or iPad", "Laptop");
    expect(await has(account.id)).toContain("computer:Laptop");
    expect((await savePossession(admin, account.id, { kind: "keys", state: "has", note: "3 keys" })).ok).toBe(true);
    expect((await getGiven(manager, applicationId))!.rows.find((r) => r.kind === "keys")!.note).toBe("3 keys");
  });

  it("can be corrected, between two people with one name, without touching what either already had", async () => {
    const { manager, admin, applicationId, account, other, task, tick, has } = await setup();
    await tick("Hand over keys and fob", "2 keys");
    await tick("Hand over the computer or iPad", "Laptop");
    await addGiven(manager, applicationId, { label: "Projector remote", note: "" });
    expect((await savePossession(admin, other.id, { kind: "computer", state: "has", note: "Their own" })).ok).toBe(true);

    await tieAccount(admin, applicationId, other.id);
    expect(await has(other.id)).toEqual(["Projector remote:", "computer:Their own", "keys:2 keys"]);
    await tieAccount(admin, applicationId, account.id);
    expect(await has(other.id)).toEqual(["computer:Their own"]);
    expect(await has(account.id)).toEqual(["Projector remote:", "computer:Laptop", "keys:2 keys"]);
    await tieAccount(admin, applicationId, null);
    expect(await has(account.id)).toEqual([]);
    expect((await getGiven(manager, applicationId))!.added).toHaveLength(1);
    expect((await task("Invite them to the staff portal and choose their modules")).state).toBe("open");
  });

  it("writes over \"they don't have one\", and taking the account back leaves it not on record", async () => {
    const { admin, applicationId, other, tick, has } = await setup();
    expect((await savePossession(admin, other.id, { kind: "keys", state: "no" })).ok).toBe(true);
    await tick("Hand over keys and fob", "2 keys");
    await tieAccount(admin, applicationId, other.id);
    expect(await has(other.id)).toEqual(["keys:2 keys"]);
    await tieAccount(admin, applicationId, null);
    expect(await has(other.id)).toEqual([]);
  });

  it("removes an added line wherever it is", async () => {
    const { manager, admin, applicationId, account, has } = await setup();
    await addGiven(manager, applicationId, { label: "Lanyard", note: "" });
    await tieAccount(admin, applicationId, account.id);
    const [line] = (await getGiven(manager, applicationId))!.added;
    expect((await removeGiven(manager, applicationId, line.id)).ok).toBe(true);
    expect(await has(account.id)).toEqual([]);
  });
});

describe("deleting the applicant's records", () => {
  const purge = (applicationId: string) => getDb().transaction((tx) => deleteApplicationDataTx(tx, applicationId));

  it("before an account is named, takes the record with them", async () => {
    const { manager, applicationId } = await setup();
    await addGiven(manager, applicationId, { label: "Lanyard", note: "" });
    await purge(applicationId);
    expect(await ownerDb().select().from(onboardingExtra)).toEqual([]);
  });

  it("after, it stays with the staff member", async () => {
    const { manager, admin, applicationId, account, tick, has } = await setup();
    await tick("Hand over keys and fob", "2 keys");
    await addGiven(manager, applicationId, { label: "Lanyard", note: "" });
    await tieAccount(admin, applicationId, account.id);
    await purge(applicationId);
    expect(await has(account.id)).toEqual(["Lanyard:", "keys:2 keys"]);
  });
});
