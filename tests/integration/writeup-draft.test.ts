// Draft with AI: what it reads, returns and records.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { v7 as uuidv7 } from "uuid";
import { getApplication } from "@/data/access/candidates";
import { recordFeedback, recordVote } from "@/data/access/committee";
import { declineApplication, setRating } from "@/data/access/moves";
import { writeNote } from "@/data/access/notes";
import { AI_DRAFT_FAILED, AI_DRAFT_UNAVAILABLE, aiDraftAvailable, draftWriteup, saveWriteup } from "@/data/access/writeups";
import { buildDraftInput, DRAFT_DOCUMENTS_MAX, DRAFT_NOTES_MAX } from "@/data/hiring/writeup-draft";
import { AiDraftError } from "@/data/platform/ai";
import { draftUserMessage, FAKE_DRAFT, getAiDraftService, setAiDraftServiceForTests, type WriteupDraftTexts } from "@/data/platform/ai-writeup-draft";
import { auditEvents, nonIdDetails, resetDatabase } from "./helpers";
import { DRAFT, recordingService, setup, addDoc, events, writeupRows, historyKinds } from "./writeup-draft-setup";

describe("Draft with AI (story 3.2)", () => {
  let fake: ReturnType<typeof recordingService>;

  beforeEach(async () => {
    await resetDatabase();
    fake = recordingService();
    setAiDraftServiceForTests(fake.service);
  });
  afterEach(() => {
    setAiDraftServiceForTests(undefined);
    vi.restoreAllMocks();
  });

  it("E03-REQ-08, 10: the hiring manager gets the four texts; no writeup row is created", async () => {
    const { hm, sam } = await setup();
    expect(await draftWriteup(hm, sam)).toEqual({ ok: true, data: DRAFT });
    expect(fake.calls).toHaveLength(1);
    expect(await writeupRows()).toEqual([]);
    expect(await historyKinds(sam)).not.toContain("writeup_drafted_ai");
  });

  it("E03-REQ-10: a draft on an existing writeup changes nothing stored", async () => {
    const { hm, sam } = await setup();
    await saveWriteup(hm, sam, { summary: "Mine", strengths: "", concerns: "", questions: "", baseVersion: 0 });
    const [before] = await writeupRows();
    expect((await draftWriteup(hm, sam)).ok).toBe(true);
    expect(await writeupRows()).toEqual([before]);
  });

  it("E03-REQ-52: an admin may draft", async () => {
    const { admin, sam } = await setup();
    expect(await draftWriteup(admin, sam)).toEqual({ ok: true, data: DRAFT });
  });

  it("E03-REQ-09: the input holds name, role, stage, searchable non-removed document text and notes; never email, phone, rating or outcome reason", async () => {
    const { hm, sam } = await setup();
    await setRating(hm, sam, { rating: "top_candidate" });
    const resume = await addDoc(sam, { fileName: "resume.txt", text: "Resume: youth ministry since 2019." });
    await addDoc(sam, { fileName: "old.txt", text: "REMOVED-DOCUMENT-TEXT", removed: true });
    await addDoc(sam, { fileName: "scan.pdf", text: "PENDING-DOCUMENT-TEXT", status: "pending" });
    await addDoc(sam, { fileName: "blank.pdf", text: "NOT-SEARCHABLE-TEXT", status: "not_searchable" });
    const letter = await addDoc(sam, { fileName: "letter.txt", text: "Cover letter: I love teaching." });
    expect([resume, letter]).toHaveLength(2);
    await writeNote(hm, sam, { body: "First call went well." });
    await writeNote(hm, sam, { body: "References are strong." });
    await declineApplication(hm, sam, { reason: "OUTCOME-REASON-SECRET" });

    expect((await draftWriteup(hm, sam)).ok).toBe(true);
    const [input] = fake.calls;
    expect(Object.keys(input).sort()).toEqual(["candidateName", "documents", "notes", "roleTitle", "stage"]);
    expect(input.candidateName).toBe("Sam Rivera");
    expect(input.roleTitle).toBe("Youth Pastor");
    const profile = (await getApplication(hm, sam))!;
    expect(input.stage).toBe(profile.stage.name);
    // Newest first, each labelled by its file name.
    expect(input.documents).toEqual([
      { fileName: "letter.txt", text: "Cover letter: I love teaching." },
      { fileName: "resume.txt", text: "Resume: youth ministry since 2019." },
    ]);
    expect(input.notes).toEqual(["References are strong.", "First call went well."]);
    const sent = JSON.stringify(input) + draftUserMessage(input);
    for (const secret of ["sam.secret@example.org", "555-0199", "5550199", "top_candidate", "Top candidate", "OUTCOME-REASON-SECRET", "REMOVED-DOCUMENT-TEXT", "PENDING-DOCUMENT-TEXT", "NOT-SEARCHABLE-TEXT", "Hana Manager"]) {
      expect(sent).not.toContain(secret);
    }

    const [drafted] = await events("writeup.drafted");
    expect(drafted.details).toEqual({ applicationId: sam, roleId: profile.role.id, documentCount: 2, noteCount: 2, truncated: false });
  });

  it("E03-REQ-09, 38: committee feedback and votes never reach the AI input", async () => {
    const { hm, sam } = await setup();
    await writeNote(hm, sam, { body: "First call went well." });
    const yesterday = new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10);
    expect((await recordFeedback(hm, sam, { receivedOn: yesterday, source: "FEEDBACK-SOURCE-SECRET", body: "FEEDBACK-BODY-SECRET" })).ok).toBe(true);
    const voted = await recordVote(hm, sam, { body: "committee", outcome: "recommended", decidedOn: yesterday, note: "VOTE-NOTE-SECRET", correctionReason: "" });
    expect(voted.ok).toBe(true);

    expect((await draftWriteup(hm, sam)).ok).toBe(true);
    const [input] = fake.calls;
    expect(Object.keys(input).sort()).toEqual(["candidateName", "documents", "notes", "roleTitle", "stage"]);
    expect(input.notes).toEqual(["First call went well."]);
    const sent = JSON.stringify(input) + draftUserMessage(input);
    for (const secret of ["FEEDBACK-SOURCE-SECRET", "FEEDBACK-BODY-SECRET", "VOTE-NOTE-SECRET", "Recommended"]) {
      expect(sent).not.toContain(secret);
    }
  });

  it("E03-REQ-09: caps apply (documents 60,000, notes 20,000 characters, newest first) and the event says truncated", async () => {
    const { hm, sam } = await setup();
    await addDoc(sam, { fileName: "oldest.txt", text: "O".repeat(30_000) });
    await addDoc(sam, { fileName: "middle.txt", text: "M".repeat(40_000) });
    await addDoc(sam, { fileName: "newest.txt", text: "N".repeat(50_000) });
    for (const c of ["a", "b", "c"]) await writeNote(hm, sam, { body: c.repeat(9_000) });

    expect((await draftWriteup(hm, sam)).ok).toBe(true);
    const [input] = fake.calls;
    expect(input.documents.map((d) => [d.fileName, d.text.length])).toEqual([
      ["newest.txt", 50_000],
      ["middle.txt", 10_000],
    ]);
    expect(input.documents.reduce((n, d) => n + d.text.length, 0)).toBe(DRAFT_DOCUMENTS_MAX);
    expect(input.notes.map((n) => [n[0], n.length])).toEqual([
      ["c", 9_000],
      ["b", 9_000],
      ["a", 2_000],
    ]);
    expect(input.notes.join("").length).toBe(DRAFT_NOTES_MAX);
    const [drafted] = await events("writeup.drafted");
    expect(drafted.details).toMatchObject({ documentCount: 2, noteCount: 3, truncated: true });
  });

  it("buildDraftInput: pure trim; empty texts are left out, nothing cut means truncated false", () => {
    const at = (s: string) => new Date(`2026-02-0${s}T00:00:00Z`);
    const built = buildDraftInput({
      candidateName: "Sam",
      roleTitle: "Youth Pastor",
      stage: "Interview",
      documents: [
        { fileName: "a.txt", text: "  first  ", uploadedAt: at("1") },
        { fileName: "empty.txt", text: "   ", uploadedAt: at("3") },
        { fileName: "b.txt", text: "second", uploadedAt: at("2") },
      ],
      notes: [{ body: "old", createdAt: at("1") }, { body: "new", createdAt: at("2") }],
    });
    expect(built).toEqual({
      input: {
        candidateName: "Sam",
        roleTitle: "Youth Pastor",
        stage: "Interview",
        documents: [
          { fileName: "b.txt", text: "second" },
          { fileName: "a.txt", text: "first" },
        ],
        notes: ["new", "old"],
      },
      documentCount: 2,
      noteCount: 2,
      truncated: false,
    });
  });

  it("E03-REQ-11: a save with draftedWithAi writes writeup_drafted_ai; a plain save stays writeup_updated", async () => {
    const { hm, sam } = await setup();
    const drafted = await draftWriteup(hm, sam);
    if (!drafted.ok) throw new Error("draft failed");
    expect(await saveWriteup(hm, sam, { ...drafted.data, summary: `${drafted.data.summary} Edited.`, baseVersion: 0, draftedWithAi: true })).toEqual({
      ok: true,
      data: { version: 1, changed: true },
    });
    expect(await saveWriteup(hm, sam, { ...drafted.data, concerns: "Mine now.", baseVersion: 1 })).toEqual({ ok: true, data: { version: 2, changed: true } });
    const kinds = (await historyKinds(sam)).filter((k) => k.startsWith("writeup_"));
    expect(kinds.sort()).toEqual(["writeup_drafted_ai", "writeup_updated"]);
    const profile = (await getApplication(hm, sam))!;
    expect(profile.history.filter((h) => h.kind.startsWith("writeup_")).map((h) => h.kind)).toEqual(["writeup_updated", "writeup_drafted_ai"]);
    // The draft's saved text is stored by 3.1's save; the audit event is unchanged.
    const updated = await events("writeup.updated");
    expect(updated.map((e) => e.details)).toEqual([
      { applicationId: sam, roleId: profile.role.id, version: 1 },
      { applicationId: sam, roleId: profile.role.id, version: 2 },
    ]);
    // An unchanged save with the flag records nothing; a bad flag is refused.
    expect(await saveWriteup(hm, sam, { ...drafted.data, concerns: "Mine now.", baseVersion: 2, draftedWithAi: true })).toEqual({
      ok: true,
      data: { version: 2, changed: false },
    });
    expect(await saveWriteup(hm, sam, { ...drafted.data, baseVersion: 2, draftedWithAi: "yes" })).toEqual({
      ok: false,
      error: { code: "invalid_input", message: "Reload the page and try again." },
    });
    expect((await historyKinds(sam)).filter((k) => k.startsWith("writeup_"))).toHaveLength(2);
  });

  it("E03-REQ-12: no key: not available, draftWriteup is unavailable and records nothing; a key or the fake transport makes it available", async () => {
    const { hm, sam } = await setup();
    setAiDraftServiceForTests(undefined);
    const saved = { key: process.env.ANTHROPIC_API_KEY, transport: process.env.AI_DRAFT_TRANSPORT };
    try {
      delete process.env.ANTHROPIC_API_KEY;
      delete process.env.AI_DRAFT_TRANSPORT;
      expect(aiDraftAvailable()).toBe(false);
      expect(getAiDraftService()).toBeNull();
      const before = (await auditEvents()).length;
      expect(await draftWriteup(hm, sam)).toEqual({ ok: false, error: { code: "unavailable", message: AI_DRAFT_UNAVAILABLE } });
      expect((await auditEvents()).length).toBe(before);

      process.env.ANTHROPIC_API_KEY = "test-only-not-a-real-key";
      expect(aiDraftAvailable()).toBe(true);
      expect(getAiDraftService()).not.toBeNull();
      delete process.env.ANTHROPIC_API_KEY;

      process.env.AI_DRAFT_TRANSPORT = "fake";
      expect(aiDraftAvailable()).toBe(true);
      expect(await draftWriteup(hm, sam)).toEqual({ ok: true, data: FAKE_DRAFT });
    } finally {
      if (saved.key === undefined) delete process.env.ANTHROPIC_API_KEY;
      else process.env.ANTHROPIC_API_KEY = saved.key;
      if (saved.transport === undefined) delete process.env.AI_DRAFT_TRANSPORT;
      else process.env.AI_DRAFT_TRANSPORT = saved.transport;
    }
    setAiDraftServiceForTests(null);
    expect(aiDraftAvailable()).toBe(false);
  });

  it.each([
    ["an adapter error (refusal)", () => Promise.reject(new AiDraftError("refusal")), "refusal"],
    ["a timeout", () => Promise.reject(new AiDraftError("timeout")), "timeout"],
    ["invalid JSON", () => Promise.reject(new AiDraftError("bad_json")), "bad_json"],
    ["an unknown throw carrying text", () => Promise.reject(new Error("Sam Rivera sam.secret@example.org")), "unknown"],
  ])("E03-REQ-13: %s: ai_failed with the safe message; the log has the code only; the request is still recorded", async (_name, answer, code) => {
    const { hm, sam } = await setup();
    fake = recordingService(answer as () => Promise<WriteupDraftTexts>);
    setAiDraftServiceForTests(fake.service);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await draftWriteup(hm, sam)).toEqual({ ok: false, error: { code: "ai_failed", message: AI_DRAFT_FAILED } });
    expect(AI_DRAFT_FAILED).toBe("The draft didn't work. Try again, or write it yourself.");
    expect(log.mock.calls).toEqual([["writeup.draft_failed", { code }]]);
    expect(await events("writeup.drafted")).toHaveLength(1);
    expect(await writeupRows()).toEqual([]);
  });

  it("E03-REQ-14, 55: one writeup.drafted event per request with ids and counts only", async () => {
    const { hm, sam } = await setup();
    await addDoc(sam, { fileName: "resume.txt", text: "Resume text" });
    await writeNote(hm, sam, { body: "A note" });
    await draftWriteup(hm, sam);
    await draftWriteup(hm, sam);
    const drafted = await events("writeup.drafted");
    expect(drafted).toHaveLength(2);
    for (const e of drafted) {
      expect(e).toMatchObject({ outcome: "allowed", actorUserId: hm.userId, recordType: "candidate_writeup", recordId: sam });
      expect(nonIdDetails(e.details as Record<string, unknown>, new Set())).toEqual([]);
      expect(JSON.stringify(e.details)).not.toMatch(/Resume text|A note|Draft|resume\.txt|Sam/);
    }
  });

  it("E03-REQ-14: console output during a draft holds none of the input or output texts", async () => {
    const { hm, sam } = await setup();
    await addDoc(sam, { fileName: "resume-zebulon.txt", text: "Zebulonquist resume body" });
    await writeNote(hm, sam, { body: "Quorvath note body" });
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    await draftWriteup(hm, sam);
    fake = recordingService(() => Promise.reject(new Error("Zebulonquist Quorvath Draft summary")));
    setAiDraftServiceForTests(fake.service);
    await draftWriteup(hm, sam);
    const everything = JSON.stringify(spies.map((s) => s.mock.calls));
    for (const text of ["Zebulonquist", "Quorvath", "resume-zebulon", "Sam Rivera", "Youth Pastor", ...Object.values(DRAFT)]) {
      expect(everything).not.toContain(text);
    }
  });

  it("E03-REQ-53: an interviewer is refused and recorded; the adapter is never called", async () => {
    const { chad, sam } = await setup();
    expect(await draftWriteup(chad, sam)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(fake.calls).toEqual([]);
    const [refused] = await events("writeup.drafted");
    expect(refused).toMatchObject({ outcome: "refused", actorUserId: chad.userId, recordType: "candidate_writeup", recordId: sam });
    expect(refused.details).toEqual({ permission: "writeup.manage" });
    expect(await draftWriteup(null, sam)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(fake.calls).toEqual([]);
  });

  it("an unknown or malformed application is not found; the adapter is not called", async () => {
    const { hm } = await setup();
    expect(await draftWriteup(hm, uuidv7())).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await draftWriteup(hm, "not-a-uuid")).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(fake.calls).toEqual([]);
    expect(await events("writeup.drafted")).toEqual([]);
  });
});
