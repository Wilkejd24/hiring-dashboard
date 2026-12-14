import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { removeDocument, uploadDocument } from "@/src/access/documents";
import { writeNote } from "@/src/access/notes";
import { searchCandidates, type SearchOutcome } from "@/src/access/search";
import { extractDocumentText } from "@/src/access/text-extraction";
import type { ActionResult } from "@/src/core/result";
import { user } from "@/src/core/schema";
import { likePattern } from "@/src/hiring/search";
import { getDb } from "@/src/platform/db";
import { memoryFileStore, setFileStoreForTests } from "@/src/platform/files";
import { setOcrServiceForTests, visionOcrService } from "@/src/platform/ocr";
import { buildPdf } from "@/tests/fixtures/pdf";
import { recordedVisionResponse, replayFetch } from "@/tests/fixtures/vision";
import { actorFor, addCandidateOk, addUser, auditEvents, nonIdDetails, openRole, resetDatabase } from "./helpers";

type Done = Extract<SearchOutcome, { status: "done" }>;

function done(result: ActionResult<SearchOutcome>): Done {
  if (!result.ok || result.data.status !== "done") throw new Error(`search failed: ${JSON.stringify(result)}`);
  return result.data;
}

const names = (d: Done) => d.results.map((r) => r.name);
const H = (word: string) => `${word}`;

async function upload(actor: Parameters<typeof uploadDocument>[0], applicationId: string, name: string, bytes: Uint8Array) {
  const result = await uploadDocument(actor, applicationId, { name, bytes });
  if (!result.ok) throw new Error(`upload failed: ${JSON.stringify(result)}`);
  await extractDocumentText(result.data.documentId);
  return result.data.documentId;
}

/**
 * Sam (Youth Pastor): Resume.pdf says Spanish. Ana (Worship Director): Chad's
 * note says Spanish, and her scanned Reference letter.pdf (read by the
 * recorded Vision response) says Spanish-language. Luis Spanish-Ortega
 * (Custodian): his name. Maria (Custodian): her email only.
 */
async function world() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana", appRole: "hiring_manager" }));
  const chad = actorFor(await addUser({ email: "chad@example.org", name: "Chad", appRole: "interviewer" }));
  const admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada", appRole: "admin" }));
  const youth = await openRole(hm, "Youth Pastor");
  const worship = await openRole(hm, "Worship Director");
  const custodian = await openRole(hm, "Custodian");
  const sam = await addCandidateOk(hm, youth.id, { name: "Sam Rivera", email: "sam@example.org" });
  const ana = await addCandidateOk(hm, worship.id, { name: "Ana Cruz", email: "ana@example.org" });
  const luis = await addCandidateOk(hm, custodian.id, { name: "Luis Spanish-Ortega" });
  const maria = await addCandidateOk(hm, custodian.id, { name: "Maria Lopez", email: "maria.lopez@example.org" });
  const resume = await upload(
    hm,
    sam,
    "Resume.pdf",
    buildPdf([{ text: "Sam Rivera. Fluent in Spanish and English; led bilingual youth retreats at three churches." }]),
  );
  await upload(hm, ana, "Reference letter.pdf", buildPdf([{ scanned: true }, { scanned: true }]));
  const note = await writeNote(chad, ana, { body: "She taught Spanish at a charter school for four years before moving here with her family." });
  if (!note.ok) throw new Error("note failed");
  return { hm, chad, admin, youth, worship, custodian, sam, ana, luis, maria, resume };
}

describe("candidate search (story 2.5, E02-REQ-37..39, AD-18)", () => {
  beforeEach(async () => {
    await resetDatabase();
    setFileStoreForTests(memoryFileStore());
    setOcrServiceForTests(visionOcrService("test-only-vision-key", replayFetch(await recordedVisionResponse()).fetchImpl));
  });
  afterEach(() => {
    setFileStoreForTests(null);
    setOcrServiceForTests(undefined);
  });

  it("E02-REQ-37: a name, an email, a note word and a document word each find their candidate", async () => {
    const w = await world();
    expect(names(done(await searchCandidates(w.hm, { q: "Rivera" })))).toEqual(["Sam Rivera"]);
    expect(names(done(await searchCandidates(w.hm, { q: "lopez@" })))).toEqual(["Maria Lopez"]);
    expect(names(done(await searchCandidates(w.hm, { q: "charter school" })))).toEqual(["Ana Cruz"]);
    expect(names(done(await searchCandidates(w.hm, { q: "bilingual" })))).toEqual(["Sam Rivera"]);
  });

  it("all roles by default, a name hit first; the result names its role and stage", async () => {
    const w = await world();
    const found = done(await searchCandidates(w.hm, { q: "Spanish" }));
    expect(names(found)[0]).toBe("Luis Spanish-Ortega");
    expect(names(found).sort()).toEqual(["Ana Cruz", "Luis Spanish-Ortega", "Sam Rivera"]);
    const sam = found.results.find((r) => r.name === "Sam Rivera")!;
    expect(sam).toMatchObject({ applicationId: w.sam, roleId: w.youth.id, roleTitle: "Youth Pastor", outcome: null });
    expect(sam.stage.name).toBe("Applied");
    expect(found.roles.map((r) => r.title)).toEqual(["Custodian", "Worship Director", "Youth Pastor"]);
  });

  it("E02-REQ-38: one role limits the search; an unknown or malformed role finds nothing", async () => {
    const w = await world();
    expect(names(done(await searchCandidates(w.hm, { q: "Spanish", role: w.youth.id })))).toEqual(["Sam Rivera"]);
    expect(names(done(await searchCandidates(w.hm, { q: "Spanish", role: w.worship.id })))).toEqual(["Ana Cruz"]);
    expect(names(done(await searchCandidates(w.hm, { q: "Spanish", role: uuidv7() })))).toEqual([]);
    const malformed = done(await searchCandidates(w.hm, { q: "Spanish", role: "not-a-role" }));
    expect(malformed.results).toEqual([]);
    const events = (await auditEvents()).filter((e) => e.action === "candidate.searched");
    expect(events.at(-1)!.details).toEqual({ roleId: null, unknownRole: true, applicationIds: [], count: 0 });
  });

  it("E02-REQ-39: a word only in the scanned reference letter names that document, word highlighted", async () => {
    const w = await world();
    const [ana] = done(await searchCandidates(w.hm, { q: "musicians" })).results;
    expect(ana.name).toBe("Ana Cruz");
    expect(ana.snippets).toHaveLength(1);
    expect(ana.snippets[0]).toMatchObject({ source: "document", label: "In Reference letter.pdf" });
    expect(ana.snippets[0].text).toContain(H("musicians"));
  });

  it("snippets: 'In Resume.pdf', 'In a note by Chad', 'In name', 'In email'; about 12 words; the word highlighted", async () => {
    const w = await world();
    const found = done(await searchCandidates(w.hm, { q: "Spanish" }));
    const by = (name: string) => found.results.find((r) => r.name === name)!.snippets;
    expect(by("Sam Rivera").map((s) => s.label)).toEqual(["In Resume.pdf"]);
    expect(by("Sam Rivera")[0].text).toContain(H("Spanish"));
    const ana = by("Ana Cruz");
    expect(ana.map((s) => s.label).sort()).toEqual(["In Reference letter.pdf", "In a note by Chad"]);
    const note = ana.find((s) => s.source === "note")!;
    expect(note.text).toContain(H("Spanish"));
    const words = note.text.replace(/[]/g, "").split(/\s+/).filter(Boolean).length;
    expect(words).toBeGreaterThanOrEqual(8);
    expect(words).toBeLessThanOrEqual(14);
    expect(by("Luis Spanish-Ortega")).toEqual([{ source: "name", label: "In name", text: `Luis ${H("Spanish")}-Ortega` }]);
    const email = done(await searchCandidates(w.hm, { q: "maria.lopez" })).results[0].snippets;
    expect(email).toEqual([{ source: "email", label: "In email", text: `${H("maria.lopez")}@example.org` }]);
  });

  it("removed documents never match", async () => {
    const w = await world();
    expect((await removeDocument(w.hm, w.resume)).ok).toBe(true);
    expect(done(await searchCandidates(w.hm, { q: "bilingual" })).results).toEqual([]);
    const spanish = done(await searchCandidates(w.hm, { q: "Spanish" }));
    expect(names(spanish)).not.toContain("Sam Rivera");
  });

  it("minimum length: under 2 characters runs nothing and records nothing, even with no session", async () => {
    const w = await world();
    const before = (await auditEvents()).length;
    expect(await searchCandidates(w.hm, { q: "S" })).toEqual({ ok: true, data: { status: "too_short" } });
    expect(await searchCandidates(w.hm, { q: "  S  " })).toEqual({ ok: true, data: { status: "too_short" } });
    expect(await searchCandidates(null, { q: "" })).toEqual({ ok: true, data: { status: "too_short" } });
    expect((await auditEvents()).length).toBe(before);
    expect(names(done(await searchCandidates(w.hm, { q: "Spanish" }))).length).toBe(3);
  });

  it("E02-REQ-43: an interviewer gets the same results and snippets as the hiring manager", async () => {
    const w = await world();
    for (const q of ["Spanish", "musicians", "charter", "lopez"]) {
      const asHm = done(await searchCandidates(w.hm, { q }));
      const asChad = done(await searchCandidates(w.chad, { q }));
      expect(asChad.results, q).toEqual(asHm.results);
    }
  });

  it("text is applicant data: no session or a deactivated user is refused with a refused candidate.searched event", async () => {
    const w = await world();
    const anon = await searchCandidates(null, { q: "Spanish" });
    expect(anon).toMatchObject({ ok: false, error: { code: "forbidden" } });
    await getDb().update(user).set({ active: false }).where(eq(user.id, w.chad.userId));
    const gone = await searchCandidates(w.chad, { q: "Spanish" });
    expect(gone).toMatchObject({ ok: false, error: { code: "forbidden" } });
    const refused = (await auditEvents()).filter((e) => e.action === "candidate.searched" && e.outcome === "refused");
    expect(refused.map((e) => e.actorUserId)).toEqual([null, w.chad.userId]);
    for (const e of refused) expect(e.details).toEqual({ permission: "candidate.search" });
  });

  it("E02-REQ-42, 50: admins search; every search records the role filter and result ids only, never the words", async () => {
    const w = await world();
    const found = done(await searchCandidates(w.admin, { q: "Spanish" }));
    const all = done(await searchCandidates(w.hm, { q: "Spanish", role: w.youth.id }));
    const events = (await auditEvents()).filter((e) => e.action === "candidate.searched");
    expect(events.map((e) => e.actorUserId)).toEqual([w.admin.userId, w.hm.userId]);
    expect(events[0]).toMatchObject({ outcome: "allowed", recordType: "application", recordId: null });
    expect(events[0].details).toEqual({ roleId: null, applicationIds: found.results.map((r) => r.applicationId), count: 3 });
    expect(events[1].details).toEqual({ roleId: w.youth.id, applicationIds: [w.sam], count: all.results.length });
    for (const e of events) {
      expect(nonIdDetails(e.details, new Set())).toEqual([]);
      expect(JSON.stringify(e.details).toLowerCase()).not.toContain("spanish");
    }
  });

  it("no results: an empty list, still recorded; wildcards and stop words are taken literally", async () => {
    const w = await world();
    const none = done(await searchCandidates(w.hm, { q: "Hebrew" }));
    expect(none.results).toEqual([]);
    const [event] = (await auditEvents()).filter((e) => e.action === "candidate.searched");
    expect(event.details).toEqual({ roleId: null, applicationIds: [], count: 0 });
    expect(done(await searchCandidates(w.hm, { q: "%%" })).results).toEqual([]);
    expect(done(await searchCandidates(w.hm, { q: "__" })).results).toEqual([]);
    expect(done(await searchCandidates(w.hm, { q: "the" })).results).toEqual([]);
    expect(likePattern("50%_a\\b")).toBe("%50\\%\\_a\\\\b%");
    expect(await searchCandidates(w.hm, { q: "x".repeat(201) })).toMatchObject({ ok: false, error: { code: "invalid_input" } });
  });

  it("pending and not-searchable documents never match; marker characters in a note never break a snippet", async () => {
    const w = await world();
    setOcrServiceForTests(null);
    const unread = await uploadDocument(w.hm, w.maria, { name: "Unread.pdf", bytes: buildPdf([{ text: "Mentions the xylophone ensemble prominently." }]) });
    expect(unread.ok).toBe(true); // not extracted: still pending
    expect(done(await searchCandidates(w.hm, { q: "xylophone" })).results).toEqual([]);
    await writeNote(w.hm, w.maria, { body: "Plays the marimba at the Christmas concert every year." });
    const [maria] = done(await searchCandidates(w.hm, { q: "marimba" })).results;
    expect(maria.snippets[0].text.match(//g)).toHaveLength(1);
    expect(maria.snippets[0].text).toContain(H("marimba"));
  });
});
