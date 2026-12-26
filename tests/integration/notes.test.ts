import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { getApplication } from "@/data/access/candidates";
import * as notesModule from "@/data/access/notes";
import { editNote, writeNote } from "@/data/access/notes";
import { applicationHistory, note } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { actorFor, addCandidateOk, addUser, auditEvents, openRole, resetDatabase } from "./helpers";

async function setup() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const chad = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  const admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  const role = await openRole(hm);
  const sam = await addCandidateOk(hm, role.id, { name: "Sam Rivera", email: "sam@example.org" });
  return { hm, chad, admin, role, sam };
}

async function writeOk(...args: Parameters<typeof writeNote>) {
  const result = await writeNote(...args);
  if (!result.ok) throw new Error(`writeNote failed: ${JSON.stringify(result)}`);
  return result.data.noteId;
}

async function historyOf(applicationId: string) {
  return getDb().select().from(applicationHistory).where(eq(applicationHistory.applicationId, applicationId));
}

describe("notes", () => {
  beforeEach(resetDatabase);

  it("E02-REQ-21, 22: Chad writes a note; the hiring manager's profile lists it with Chad as author; history 'wrote a note'", async () => {
    const { hm, chad, role, sam } = await setup();
    const result = await writeNote(chad, sam, { body: "Warm, clear" });
    expect(result).toMatchObject({ ok: true, data: { noteId: expect.any(String) } });
    if (!result.ok) return;

    const profile = (await getApplication(hm, sam))!;
    expect(profile.notes).toEqual([
      expect.objectContaining({ id: result.data.noteId, authorUserId: chad.userId, authorName: "Chad Interviewer", body: "Warm, clear", edited: false }),
    ]);
    expect(profile.history[0]).toMatchObject({ kind: "note_added", actorName: "Chad Interviewer", from: null, to: null, reason: null });

    const [created] = (await auditEvents()).filter((e) => e.action === "note.created");
    expect(created).toMatchObject({ outcome: "allowed", actorUserId: chad.userId, recordType: "note", recordId: result.data.noteId });
    expect(created.details).toEqual({ applicationId: sam, roleId: role.id });

    // Both can add notes; newest first.
    await writeOk(hm, sam, { body: "Strong first interview." });
    expect((await getApplication(chad, sam))!.notes.map((n) => n.body)).toEqual(["Strong first interview.", "Warm, clear"]);
  });

  it("a blank note is a field error: nothing saved, no event", async () => {
    const { chad, sam } = await setup();
    const before = (await auditEvents()).length;
    for (const body of ["", "   \n  ", undefined]) {
      expect(await writeNote(chad, sam, { body })).toMatchObject({ ok: false, error: { code: "invalid_input", fields: { body: "Write a note first." } } });
    }
    expect(await getDb().select().from(note)).toHaveLength(0);
    expect((await auditEvents()).length).toBe(before);
  });

  it("line breaks are kept; up to 10,000 characters", async () => {
    const { chad, sam } = await setup();
    await writeOk(chad, sam, { body: "  Line one\n\nLine two  " });
    const [saved] = await getDb().select().from(note);
    expect(saved.body).toBe("Line one\n\nLine two");
    expect(await writeNote(chad, sam, { body: "x".repeat(10_000) })).toMatchObject({ ok: true });
    expect(await writeNote(chad, sam, { body: "x".repeat(10_001) })).toMatchObject({
      ok: false,
      error: { fields: { body: "Keep the note under 10,000 characters." } },
    });
  });

  it("E02-REQ-23: the author edits their note: text replaced, edited, history 'edited a note'; the same text changes nothing", async () => {
    const { hm, chad, sam } = await setup();
    const id = await writeOk(chad, sam, { body: "Warm, clear" });
    expect(await editNote(chad, id, { body: "Warm, clear, kind" })).toEqual({ ok: true, data: { changed: true } });

    const [n] = (await getApplication(hm, sam))!.notes;
    expect(n).toMatchObject({ body: "Warm, clear, kind", edited: true });
    expect(n.updatedAt.getTime()).toBeGreaterThan(n.createdAt.getTime());
    const history = (await getApplication(hm, sam))!.history;
    expect(history[0]).toMatchObject({ kind: "note_edited", actorName: "Chad Interviewer" });
    const [updated] = (await auditEvents()).filter((e) => e.action === "note.updated");
    expect(updated).toMatchObject({ outcome: "allowed", recordType: "note", recordId: id, details: { applicationId: sam } });

    const events = (await auditEvents()).length;
    const rows = (await historyOf(sam)).length;
    expect(await editNote(chad, id, { body: "  Warm, clear, kind " })).toEqual({ ok: true, data: { changed: false } });
    expect((await auditEvents()).length).toBe(events);
    expect((await historyOf(sam)).length).toBe(rows);
  });

  it("E02-REQ-24, AD-20: editing another's note is forbidden and recorded with rule not_author; the note is unchanged", async () => {
    const { hm, chad, sam } = await setup();
    const hmNote = await writeOk(hm, sam, { body: "HM's own words" });
    const chadNote = await writeOk(chad, sam, { body: "Chad's words" });
    const rows = (await historyOf(sam)).length;

    for (const [who, id] of [
      [chad, hmNote],
      [hm, chadNote],
    ] as const) {
      const result = await editNote(who, id, { body: "Rewritten" });
      expect(result).toEqual({ ok: false, error: { code: "forbidden", message: "You can only edit your own notes." } });
      const refusal = (await auditEvents()).at(-1)!;
      expect(refusal).toMatchObject({ action: "note.updated", outcome: "refused", actorUserId: who.userId, recordType: "note", recordId: id });
      expect(refusal.details).toEqual({ permission: "note.write_own", rule: "not_author" });
    }
    const bodies = (await getDb().select().from(note)).map((n) => n.body).sort();
    expect(bodies).toEqual(["Chad's words", "HM's own words"]);
    expect((await historyOf(sam)).length).toBe(rows);
    expect((await auditEvents()).filter((e) => e.action === "note.updated" && e.outcome === "allowed")).toHaveLength(0);
  });

  it("E02-REQ-50: an admin writes and edits their own notes", async () => {
    const { admin, sam } = await setup();
    const id = await writeOk(admin, sam, { body: "Admin note" });
    expect(await editNote(admin, id, { body: "Admin note, edited" })).toEqual({ ok: true, data: { changed: true } });
    const actions = (await auditEvents()).filter((e) => e.actorUserId === admin.userId).map((e) => `${e.action}:${e.outcome}`);
    expect(actions).toEqual(["note.created:allowed", "note.updated:allowed"]);
  });

  it("unknown application or note: not_found, nothing saved; no actor: refused and recorded", async () => {
    const { chad, sam } = await setup();
    expect(await writeNote(chad, uuidv7(), { body: "Hello" })).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await writeNote(chad, "not-a-uuid", { body: "Hello" })).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await editNote(chad, uuidv7(), { body: "Hello" })).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await getDb().select().from(note)).toHaveLength(0);
    expect(await writeNote(null, sam, { body: "Hello" })).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect((await auditEvents()).at(-1)).toMatchObject({ action: "note.created", outcome: "refused", actorUserId: null });
  });

  it("no note deletion: the access layer offers no delete", () => {
    expect(Object.keys(notesModule).filter((k) => /delete|remove/i.test(k))).toEqual([]);
  });

  it("AD-15: note events never hold note text", async () => {
    const { hm, chad, sam } = await setup();
    const id = await writeOk(chad, sam, { body: "Secret note words" });
    await editNote(chad, id, { body: "Secret edited words" });
    await editNote(hm, id, { body: "Secret refused words" });
    await getApplication(hm, sam);
    for (const e of await auditEvents()) expect(JSON.stringify(e.details)).not.toMatch(/Secret/);
  });
});
