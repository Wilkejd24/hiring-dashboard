import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { getApplication } from "@/data/access/candidates";
import { saveWriteup } from "@/data/access/writeups";
import { user } from "@/data/core/schema";
import { applicationHistory, candidateWriteup } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { actorFor, addCandidateOk, addUser, auditEvents, nonIdDetails, openRole, resetDatabase } from "./helpers";

/** Story 3.1 (E03-REQ-01..07, 51, 52, 53): the candidate writeup, every row of the plan's matrix. */

async function setup() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const hm2 = actorFor(await addUser({ email: "hm2@example.org", name: "Hal Manager", appRole: "hiring_manager" }));
  const chad = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  const admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  const role = await openRole(hm);
  const sam = await addCandidateOk(hm, role.id, { name: "Sam Rivera", email: "sam@example.org" });
  return { hm, hm2, chad, admin, role, sam };
}

const TEXTS = {
  summary: "Sam has led youth ministry for six years.",
  strengths: "Warm with students.\nClear teacher.",
  concerns: "Little budget experience.",
  questions: "How would Sam run summer camp?",
};

const writeupRows = () => getDb().select().from(candidateWriteup);
const writeupHistory = (applicationId: string) =>
  getDb().select().from(applicationHistory).where(eq(applicationHistory.applicationId, applicationId));
const events = async (action: string) => (await auditEvents()).filter((e) => e.action === action);

describe("candidate writeup", () => {
  beforeEach(resetDatabase);

  it("E03-REQ-01, 02, 06: first save from version 0 makes version 1; the profile shows all four texts and the editor", async () => {
    const { hm, chad, role, sam } = await setup();
    const result = await saveWriteup(hm, sam, { ...TEXTS, summary: `  ${TEXTS.summary}  `, baseVersion: 0 });
    expect(result).toEqual({ ok: true, data: { version: 1, changed: true } });

    const [row] = await writeupRows();
    expect(row).toMatchObject({ applicationId: sam, ...TEXTS, version: 1, updatedBy: hm.userId });

    // Interviewers read it on the profile (E03-REQ-03, Q1).
    const profile = (await getApplication(chad, sam))!;
    expect(profile.writeup).toMatchObject({ ...TEXTS, version: 1, updatedByUserId: hm.userId, updatedByName: "Hana Manager" });
    expect(profile.writeup!.updatedAt).toBeInstanceOf(Date);

    const [updated] = await events("writeup.updated");
    expect(updated).toMatchObject({ outcome: "allowed", actorUserId: hm.userId, recordType: "candidate_writeup", recordId: sam });
    expect(updated.details).toEqual({ applicationId: sam, roleId: role.id, version: 1 });
    const [viewed] = (await events("application.viewed")).slice(-1);
    expect(viewed.details).toMatchObject({ hasWriteup: true });
  });

  it("no writeup yet: the profile's writeup is null and the view records hasWriteup false", async () => {
    const { hm, sam } = await setup();
    expect((await getApplication(hm, sam))!.writeup).toBeNull();
    const [viewed] = await events("application.viewed");
    expect(viewed.details).toMatchObject({ hasWriteup: false });
  });

  it("E03-REQ-04: two changed saves add two writeup_updated entries naming each user; no text in history", async () => {
    const { hm, admin, sam } = await setup();
    await saveWriteup(hm, sam, { ...TEXTS, baseVersion: 0 });
    expect(await saveWriteup(admin, sam, { ...TEXTS, concerns: "None now.", baseVersion: 1 })).toEqual({ ok: true, data: { version: 2, changed: true } });

    const [row] = await writeupRows();
    expect(row).toMatchObject({ version: 2, concerns: "None now.", updatedBy: admin.userId });

    const profile = (await getApplication(hm, sam))!;
    const entries = profile.history.filter((h) => h.kind === "writeup_updated");
    expect(entries.map((h) => h.actorName)).toEqual(["Ada Admin", "Hana Manager"]);
    for (const h of await writeupHistory(sam)) {
      if (h.kind !== "writeup_updated") continue;
      expect([h.fromValue, h.toValue, h.reason, h.subjectId]).toEqual([null, null, null, null]);
    }
    expect(profile.writeup).toMatchObject({ updatedByName: "Ada Admin", version: 2 });
  });

  it("unchanged save: changed false; no history, no event, version unchanged", async () => {
    const { hm, sam } = await setup();
    await saveWriteup(hm, sam, { ...TEXTS, baseVersion: 0 });
    const historyBefore = (await writeupHistory(sam)).length;
    const eventsBefore = (await auditEvents()).length;
    expect(await saveWriteup(hm, sam, { ...TEXTS, strengths: `${TEXTS.strengths}\n  `, baseVersion: 1 })).toEqual({
      ok: true,
      data: { version: 1, changed: false },
    });
    expect((await writeupRows())[0].version).toBe(1);
    expect((await writeupHistory(sam)).length).toBe(historyBefore);
    expect((await auditEvents()).length).toBe(eventsBefore);
  });

  it("E03-REQ-05: a stale base version is refused with the stored texts, version and editor; nothing written, no event", async () => {
    const { hm, hm2, sam } = await setup();
    await saveWriteup(hm, sam, { ...TEXTS, baseVersion: 0 });
    await saveWriteup(hm2, sam, { ...TEXTS, questions: "Newer question?", baseVersion: 1 });
    const historyBefore = (await writeupHistory(sam)).length;
    const eventsBefore = (await auditEvents()).length;

    const stale = await saveWriteup(hm, sam, { ...TEXTS, summary: "My older copy", baseVersion: 1 });
    expect(stale).toMatchObject({
      ok: false,
      error: {
        code: "conflict",
        message: expect.stringContaining("Hal Manager changed this writeup"),
        details: { version: "2", ...TEXTS, questions: "Newer question?", updatedBy: "Hal Manager", updatedAt: expect.any(String) },
      },
    });
    const [row] = await writeupRows();
    expect(row).toMatchObject({ version: 2, summary: TEXTS.summary, questions: "Newer question?", updatedBy: hm2.userId });
    expect((await writeupHistory(sam)).length).toBe(historyBefore);
    expect((await auditEvents()).length).toBe(eventsBefore);

    // A first save racing an existing writeup is a conflict too.
    expect(await saveWriteup(hm, sam, { ...TEXTS, baseVersion: 0 })).toMatchObject({ ok: false, error: { code: "conflict", details: { version: "2" } } });
    // A base version from the future is a conflict, not an overwrite.
    expect(await saveWriteup(hm, sam, { ...TEXTS, baseVersion: 7 })).toMatchObject({ ok: false, error: { code: "conflict" } });
    expect((await writeupRows())[0].version).toBe(2);
  });

  it("a retried save that already committed (same base, same texts) is unchanged with the stored version, not a conflict", async () => {
    const { hm, sam } = await setup();
    await saveWriteup(hm, sam, { ...TEXTS, baseVersion: 0 });
    const edited = { ...TEXTS, concerns: "Budget experience is thin." };
    expect(await saveWriteup(hm, sam, { ...edited, baseVersion: 1 })).toEqual({ ok: true, data: { version: 2, changed: true } });
    const historyBefore = (await writeupHistory(sam)).length;
    const eventsBefore = (await auditEvents()).length;

    // The client never saw the answer and sends the same save again from base 1.
    expect(await saveWriteup(hm, sam, { ...edited, baseVersion: 1 })).toEqual({ ok: true, data: { version: 2, changed: false } });
    // The same holds for a retried first save.
    expect(await saveWriteup(hm, sam, { ...edited, baseVersion: 0 })).toEqual({ ok: true, data: { version: 2, changed: false } });
    expect((await writeupRows())[0].version).toBe(2);
    expect((await writeupHistory(sam)).length).toBe(historyBefore);
    expect((await auditEvents()).length).toBe(eventsBefore);
  });

  it("concurrent saves from the same base: exactly one wins, the other is a conflict", async () => {
    const { hm, hm2, sam } = await setup();
    await saveWriteup(hm, sam, { ...TEXTS, baseVersion: 0 });
    const results = await Promise.all([
      saveWriteup(hm, sam, { ...TEXTS, summary: "A", baseVersion: 1 }),
      saveWriteup(hm2, sam, { ...TEXTS, summary: "B", baseVersion: 1 }),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok && r.error.code === "conflict")).toHaveLength(1);
    expect((await writeupRows())[0].version).toBe(2);
  });

  it("concurrent first saves: exactly one wins", async () => {
    const { hm, hm2, sam } = await setup();
    const results = await Promise.all([
      saveWriteup(hm, sam, { ...TEXTS, baseVersion: 0 }),
      saveWriteup(hm2, sam, { ...TEXTS, summary: "Other", baseVersion: 0 }),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok && r.error.code === "conflict")).toHaveLength(1);
  });

  it("E03-REQ-07: 10,001 characters in any text is a field error; 10,000 is allowed; nothing written on refusal", async () => {
    const { hm, sam } = await setup();
    const parts = { summary: "Summary of the candidate", strengths: "What we like about them", concerns: "Concerns we still have", questions: "Specific questions we still need answered" } as const;
    for (const [part, label] of Object.entries(parts)) {
      const result = await saveWriteup(hm, sam, { ...TEXTS, [part]: "x".repeat(10_001), baseVersion: 0 });
      expect(result).toMatchObject({ ok: false, error: { code: "invalid_input", fields: { [part]: `Keep “${label}” under 10,000 characters.` } } });
    }
    expect(await writeupRows()).toHaveLength(0);
    expect(await events("writeup.updated")).toHaveLength(0);
    expect(await saveWriteup(hm, sam, { summary: "x".repeat(10_000), strengths: "y".repeat(10_000), concerns: "", questions: "", baseVersion: 0 })).toMatchObject({ ok: true });
  });

  it("empty: all four blank on a first save is refused with 'Write something first.'; one text is enough", async () => {
    const { hm, sam } = await setup();
    for (const input of [{ baseVersion: 0 }, { summary: " ", strengths: "\n", concerns: "", questions: "  ", baseVersion: 0 }]) {
      expect(await saveWriteup(hm, sam, input)).toEqual({ ok: false, error: { code: "invalid_input", message: "Write something first." } });
    }
    expect(await writeupRows()).toHaveLength(0);
    expect(await saveWriteup(hm, sam, { questions: "Only a question", baseVersion: 0 })).toMatchObject({ ok: true });
    expect((await writeupRows())[0]).toMatchObject({ summary: "", strengths: "", concerns: "", questions: "Only a question" });
  });

  it("a missing or bad base version is invalid input", async () => {
    const { hm, sam } = await setup();
    for (const baseVersion of [undefined, -1, 1.5, "1"]) {
      expect(await saveWriteup(hm, sam, { ...TEXTS, baseVersion })).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    }
    expect(await writeupRows()).toHaveLength(0);
  });

  it("E03-REQ-03, 53: an interviewer, a null actor and a deactivated user are refused and recorded; nothing written", async () => {
    const { hm, sam } = await setup();
    const gone = await addUser({ email: "gone@example.org", name: "Gone User", appRole: "hiring_manager" });
    const goneActor = actorFor(gone);
    await getDb().update(user).set({ active: false }).where(eq(user.id, gone.id));
    const chad = actorFor((await getDb().select().from(user).where(eq(user.email, "chad@example.org")))[0]);

    for (const actor of [chad, null, goneActor]) {
      expect(await saveWriteup(actor, sam, { ...TEXTS, baseVersion: 0 })).toMatchObject({ ok: false, error: { code: "forbidden" } });
    }
    const refused = await events("writeup.updated");
    expect(refused).toHaveLength(3);
    for (const e of refused) {
      expect(e).toMatchObject({ outcome: "refused", recordType: "candidate_writeup", recordId: sam });
      expect(e.details).toMatchObject({ permission: "writeup.manage" });
    }
    expect(refused.map((e) => e.actorUserId)).toEqual([chad.userId, null, gone.id]);
    expect(await writeupRows()).toHaveLength(0);
    // Refused before validation: even invalid input is recorded.
    expect(await saveWriteup(chad, sam, {})).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await saveWriteup(hm, sam, { ...TEXTS, baseVersion: 0 })).toMatchObject({ ok: true });
  });

  it("E03-REQ-52: an admin saves", async () => {
    const { admin, sam } = await setup();
    expect(await saveWriteup(admin, sam, { ...TEXTS, baseVersion: 0 })).toEqual({ ok: true, data: { version: 1, changed: true } });
  });

  it("unknown or bad application id: not_found, no allowed event", async () => {
    const { hm } = await setup();
    const before = (await auditEvents()).length;
    expect(await saveWriteup(hm, uuidv7(), { ...TEXTS, baseVersion: 0 })).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await saveWriteup(hm, "not-a-uuid", { ...TEXTS, baseVersion: 0 })).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect((await auditEvents()).length).toBe(before);
  });

  it("AD-4: writeup audit details hold ids and counts only, never text", async () => {
    const { hm, sam } = await setup();
    await saveWriteup(hm, sam, { ...TEXTS, baseVersion: 0 });
    await saveWriteup(hm, sam, { ...TEXTS, summary: "Changed", baseVersion: 1 });
    await getApplication(hm, sam);
    for (const e of await auditEvents()) {
      expect(nonIdDetails(e.details as Record<string, unknown>, new Set(["writeup.manage", "added", "role.manage", "open", "draft"]))).toEqual([]);
      const raw = JSON.stringify(e.details);
      for (const text of [...Object.values(TEXTS), "Changed"]) expect(raw).not.toContain(text);
    }
  });
});
