import { beforeEach, describe, expect, it } from "vitest";
import { archiveCandidate } from "@/data/access/candidates";
import { uploadDocument } from "@/data/access/documents";
import { declineApplication } from "@/data/access/moves";
import { getRole } from "@/data/access/roles";
import { openRowDialog } from "@/data/access/row-actions";
import { rowActions, type RowFacts } from "@/data/hiring/row-actions";
import { actorFor, addCandidateOk, addUser, auditEvents, openRole, resetDatabase } from "./helpers";

const PDF = new TextEncoder().encode("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");

const facts: RowFacts = { who: { appRole: "hiring_manager" }, archived: false, outcome: null, hasEmail: true, hasResume: true };

describe("story 17.3: what a row's ⋯ menu offers", () => {
  it("follows the person's role", () => {
    const all = ["message", "note", "interview", "move", "resume", "decline", "remove"];
    expect(rowActions(facts)).toEqual(all);
    expect(rowActions({ ...facts, who: { appRole: "admin" } })).toEqual(all);
    expect(rowActions({ ...facts, who: { appRole: "interviewer" } })).toEqual(["note", "resume"]);
  });

  it("leaves out what doesn't apply: no email, no resume, an ended or archived application", () => {
    expect(rowActions({ ...facts, hasEmail: false, hasResume: false })).toEqual(["note", "interview", "move", "decline", "remove"]);
    expect(rowActions({ ...facts, outcome: "declined" })).toEqual(["message", "note", "resume", "remove"]);
    expect(rowActions({ ...facts, archived: true })).toEqual(["resume"]);
    expect(rowActions({ ...facts, archived: true, hasResume: false })).toEqual([]);
  });
});

describe("story 17.3: the read behind a row dialog", () => {
  beforeEach(resetDatabase);

  async function setup() {
    const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
    const chad = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
    const role = await openRole(hm);
    const sam = await addCandidateOk(hm, role.id, { name: "Sam Rivera", email: "sam@example.org" });
    return { hm, chad, role, sam };
  }

  it("is the candidate page's read, with the same event, and returns only what the dialog shows", async () => {
    const { hm, role, sam } = await setup();
    const note = await openRowDialog(hm, role.id, sam, "note");
    expect(note).toMatchObject({ ok: true, data: { name: "Sam Rivera", templates: [], documents: [] } });
    expect(note.ok && note.data.mentionable.map((p) => p.name)).toEqual(["Chad Interviewer"]);
    const viewed = (await auditEvents()).filter((e) => e.action === "application.viewed");
    expect(viewed.at(-1)).toMatchObject({ outcome: "allowed", recordType: "application", recordId: sam });

    const message = await openRowDialog(hm, role.id, sam, "message");
    expect(message.ok && message.data.templates.length).toBeGreaterThan(0);
    expect(message.ok && message.data.mentionable).toEqual([]);
  });

  it("refuses what the person may not do, and what the application's state refuses now", async () => {
    const { hm, chad, role, sam } = await setup();
    expect(await openRowDialog(chad, role.id, sam, "message")).toMatchObject({ ok: false, error: { code: "changed" } });
    expect(await openRowDialog(chad, role.id, sam, "note")).toMatchObject({ ok: true });
    expect(await openRowDialog(hm, role.id, sam, "resume")).toMatchObject({ ok: false, error: { code: "changed" } });

    expect((await uploadDocument(hm, sam, { name: "Resume.pdf", bytes: PDF })).ok).toBe(true);
    expect((await getRole(hm, role.id))!.resumeHolders).toEqual([sam]);
    const resume = await openRowDialog(chad, role.id, sam, "resume");
    expect(resume.ok && resume.data.documents.map((d) => d.fileName)).toEqual(["Resume.pdf"]);

    expect((await declineApplication(hm, sam, { reason: "Not a fit" })).ok).toBe(true);
    expect(await openRowDialog(hm, role.id, sam, "decline")).toMatchObject({ ok: false, error: { code: "changed" } });
    expect((await openRowDialog(hm, role.id, sam, "remove")).ok).toBe(true);

    expect((await archiveCandidate(hm, sam)).ok).toBe(true);
    expect(await openRowDialog(hm, role.id, sam, "note")).toMatchObject({ ok: false, error: { code: "changed" } });
    expect(await openRowDialog(hm, role.id, sam, "remove")).toMatchObject({ ok: false, error: { code: "changed" } });
    expect((await openRowDialog(hm, role.id, sam, "resume")).ok).toBe(true);
  });
});
