// Story 26.3: what a staff member was given.

import { beforeEach, describe, expect, it } from "vitest";
import { isAccessRefused } from "@/data/access";
import { deleteCandidate } from "@/data/access/candidates";
import { listPossessions, savePossession } from "@/data/access/possessions";
import { NOTE_MAX, possessionSummary } from "@/data/offboarding/possession-kinds";
import { actorFor, addCandidateOk, addUser, auditEvents, openRole, resetDatabase } from "./helpers";

beforeEach(async () => {
  await resetDatabase();
});

async function people() {
  const admin = await addUser({ email: "ada@example.org", name: "Ada Admin", appRole: "admin" });
  const staff = await addUser({ email: "sam@example.org", name: "Sam Sample", appRole: "staff" });
  return { admin: actorFor(admin), staff: actorFor(staff), id: staff.id };
}

const keys = { kind: "keys", state: "has", note: "2 keys and a fob", givenOn: "2026-05-04" };

describe("what a staff member has", () => {
  it("is not on record until said, then they have it, they don't, or it is taken off the record again", async () => {
    const { admin, id } = await people();
    expect(await listPossessions(admin, id)).toEqual([]);

    expect((await savePossession(admin, id, keys)).ok).toBe(true);
    expect(await listPossessions(admin, id)).toMatchObject([{ kind: "keys", has: true, note: "2 keys and a fob", givenOn: "2026-05-04" }]);

    // A thing they don't have keeps no note and no day.
    expect((await savePossession(admin, id, { ...keys, state: "no" })).ok).toBe(true);
    expect(await listPossessions(admin, id)).toMatchObject([{ kind: "keys", has: false, note: null, givenOn: null }]);

    expect((await savePossession(admin, id, { kind: "keys", state: "unknown" })).ok).toBe(true);
    expect(await listPossessions(admin, id)).toEqual([]);
  });

  it("takes lines added by hand, changes one and takes it off", async () => {
    const { admin, id } = await people();
    expect((await savePossession(admin, id, { kind: "other", state: "has", label: "Van key" })).ok).toBe(true);
    expect((await savePossession(admin, id, { kind: "other", state: "has", label: "Projector remote" })).ok).toBe(true);
    await savePossession(admin, id, keys);
    expect(possessionSummary(await listPossessions(admin, id))).toBe("Keys and fob, Van key, Projector remote");

    const [van] = (await listPossessions(admin, id)).filter((l) => l.label === "Van key");
    expect((await savePossession(admin, id, { kind: "other", id: van!.id, state: "has", label: "Van keys" })).ok).toBe(true);
    expect((await savePossession(admin, id, { kind: "other", id: van!.id, state: "unknown" })).ok).toBe(true);
    expect((await listPossessions(admin, id)).map((l) => l.label)).toEqual(["Projector remote", null]);
    expect(await savePossession(admin, id, { kind: "other", id: van!.id, state: "no" })).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await savePossession(admin, id, { kind: "other", state: "has", label: " " })).toMatchObject({ ok: false, error: { fields: { label: "Say what it is." } } });
  });

  it("limits the note to one line of 80 characters", async () => {
    const { admin, id } = await people();
    expect((await savePossession(admin, id, { ...keys, note: "k".repeat(NOTE_MAX) })).ok).toBe(true);
    for (const note of ["k".repeat(NOTE_MAX + 1), "one\ntwo"]) {
      expect(await savePossession(admin, id, { ...keys, note })).toMatchObject({ ok: false, error: { code: "invalid_input", fields: { note: expect.any(String) } } });
    }
  });

  it("logs the person and the kind of thing, never the note or the name", async () => {
    const { admin, id } = await people();
    await savePossession(admin, id, keys);
    await savePossession(admin, id, { kind: "other", state: "has", label: "Van key", note: "the blue one" });
    const events = (await auditEvents()).filter((e) => e.action === "possession.updated");
    expect(events.map((e) => [e.recordId, e.details])).toEqual([
      [id, { kind: "keys", state: "has" }],
      [id, { kind: "other", state: "has" }],
    ]);
  });

  it("is refused without user.manage, reading and writing", async () => {
    const { staff, id } = await people();
    await expect(listPossessions(staff, id)).rejects.toSatisfy(isAccessRefused);
    expect(await savePossession(staff, id, keys)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await savePossession(staff, id, { nonsense: true })).toMatchObject({ ok: false, error: { code: "forbidden" } });
    await expect(listPossessions(null, id)).rejects.toSatisfy(isAccessRefused);
  });

  it("stays when the person's application is deleted for good", async () => {
    const { admin, id } = await people();
    await savePossession(admin, id, keys);
    const role = await openRole(admin);
    const application = await addCandidateOk(admin, role.id, { name: "Sam Sample", email: "sam@example.org" });
    expect(await deleteCandidate(admin, application, { confirmName: "Sam Sample" })).toMatchObject({ ok: true });
    expect(await listPossessions(admin, id)).toMatchObject([{ kind: "keys", has: true }]);
  });
});
