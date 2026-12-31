// Story 22.15: who may draft, the limits, saving and putting back, through the data access layer. Every person is made up.

import { sql } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getBrief, saveBrief } from "@/data/access/communications-brief";
import { draftBrief, NOTHING_TO_DRAFT } from "@/data/access/communications-brief-draft";
import { DRAFT_FAILED, DRAFT_LIMIT } from "@/data/communications/brief-draft";
import { sayYes, getRequest } from "@/data/access/communications-answers";
import { getAddForm } from "@/data/access/communications";
import { sendRequest } from "@/data/access/communications-requests";
import { blankAnswers, type Answers } from "@/data/communications/request";
import { AiDraftError } from "@/data/platform/ai";
import { briefUserMessage, fakeBriefService, setAiBriefServiceForTests, type AiBriefService } from "@/data/platform/ai-design-brief";
import { auditEvents, giveCommunicationsTo, ownerDb } from "./helpers";
import { admin, asked, design, lead, maker, NOW, other, sam, send, setUpFile } from "./communications-design-setup";

vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: () => undefined, set: () => undefined }),
}));

setUpFile();
afterEach(() => setAiBriefServiceForTests(undefined));

const use = (service: AiBriefService | null = fakeBriefService) => setAiBriefServiceForTests(service);
const draft = async (id: string, who = lead, questions: { question: string; answer: string }[] = [], now = NOW) => draftBrief(who, (await design(id)).jobId, { questions }, now);
const brief = async (id: string, who = lead) => (await getBrief(who, id, NOW))!;
const code = (c: string) => ({ ok: false, error: { code: c } });
const drafted = async () => (await auditEvents()).filter((e) => e.action === "communication_request.brief_drafted");

describe("who may draft", () => {
  it("is the job's owner and whoever handles requests, never the asker or anyone else", async () => {
    use();
    const id = await asked();
    for (const who of [lead, maker]) expect(await draft(id, who)).toMatchObject({ ok: true });
    for (const who of [sam, other]) expect(await draft(id, who)).toMatchObject(code("not_found"));
    expect(await draftBrief(null, (await design(id)).jobId, { questions: [] }, NOW)).toMatchObject(code("forbidden"));
    expect(await send(id, maker)).toMatchObject({ ok: true });
    for (const who of [lead, maker]) expect(await draft(id, who)).toMatchObject(code("conflict"));
    expect((await brief(id)).work.drafting).toBeNull();
  });

  it("is refused while closed, and still the owner's own job", async () => {
    use();
    const { jobId } = await design(await asked());
    await giveCommunicationsTo("nobody");
    for (const who of [admin, lead, sam]) expect(await draftBrief(who, jobId, { questions: [] }, NOW)).toMatchObject(code("forbidden"));
  });

  it("offers nothing and records nothing with no key", async () => {
    const id = await asked();
    use(null);
    expect((await brief(id)).work.drafting).toBeNull();
    expect(await draft(id)).toMatchObject(code("unavailable"));
    expect(await drafted()).toEqual([]);
  });

  it("needs something to draft from", async () => {
    use();
    const answers: Answers = { ...blankAnswers(), needs: ["design"], text: { about: "x" }, lists: { pieces: ["sign"] } };
    const sent = await sendRequest(sam, { what: "A sign", audience: "Kids", when: "none", date: "", note: "", answers: { ...answers, text: { about: "x", make: "template", app: "canva", varies: "x", designBy: "2027-03-01" } }, askedBy: "" }, NOW);
    if (!sent.ok) throw new Error(JSON.stringify(sent.error));
    const { places } = await getAddForm(lead, NOW);
    expect(places.length).toBeGreaterThan(0);
    const stamp = (await getRequest(lead, sent.data.id, NOW))!.stamp;
    const yes = await sayYes(lead, sent.data.id, stamp, { level: 1, placeIds: [], when: "event", date: "", weeks: "", jobs: [{ kind: "design", ownerId: maker.userId, dueOn: "" }], line: "" }, NOW);
    expect(yes).toMatchObject({ ok: true });
    await ownerDb().execute(sql`UPDATE communication_request SET answers = jsonb_set(answers, '{text}', '{}') WHERE id = ${sent.data.id}`);
    expect((await brief(sent.data.id)).work.drafting).toBe("nothing");
    expect(await draft(sent.data.id)).toMatchObject({ error: { message: NOTHING_TO_DRAFT } });
  });
});

describe("a draft", () => {
  it("sends only the story's fields of a real request", async () => {
    const seen: string[] = [];
    use({ draftBrief: async (input, ms, problem) => (seen.push(briefUserMessage(input, problem)), fakeBriefService.draftBrief(input, ms)) });
    const id = await asked();
    expect(await draft(id)).toMatchObject({ ok: true });
    for (const secret of ["Sam Staff", "sam@example.org", sam.userId, "Fellowship hall", "5:00", "2027", "Free soup"]) expect(seen[0]).not.toContain(secret);
    expect(seen[0]).toContain("<about>Secret neighbors</about>");
  });

  it("saves nothing, moves no version, and can only change the description", async () => {
    use();
    const id = await asked();
    const before = await brief(id);
    const result = await draft(id);
    if (!result.ok) throw new Error(result.error.message);
    expect(Object.keys(result.data).sort()).toEqual(["description", "questions"]);
    expect(await brief(id)).toEqual(before);
    const values = { ...before.values, description: result.data.description };
    expect(await saveBrief(lead, before.design.jobId, { version: before.design.version, values, draft: { before: before.values.description, questions: result.data.questions } }, NOW)).toMatchObject({ ok: true });
    const after = await brief(id);
    expect(after.values).toEqual(values);
    expect(after.work).toMatchObject({ touched: ["description"], draft: { before: before.values.description, questions: result.data.questions } });
  });

  it("is put back after saving, by someone else, and the draft stays through sending and unsending", async () => {
    use();
    const id = await asked();
    const first = await brief(id);
    const kept = { before: first.values.description, questions: [{ question: "Which logo?", answer: "Ours" }] };
    await saveBrief(lead, first.design.jobId, { version: first.design.version, values: { ...first.values, description: "Drafted" }, draft: kept }, NOW);
    expect(await send(id, maker)).toMatchObject({ ok: true });
    // Once it has gone, a save leaves what was kept.
    const gone = await brief(id);
    await saveBrief(lead, gone.design.jobId, { version: gone.design.version, values: gone.values, draft: { questions: [] } }, NOW);
    expect((await brief(id)).work.draft).toEqual(kept);
    expect(await send(id, maker, false)).toMatchObject({ ok: true });
    const theirs = await brief(id, maker);
    expect(theirs.work.draft).toEqual(kept);
    expect(await saveBrief(maker, theirs.design.jobId, { version: theirs.design.version, values: { ...theirs.values, description: kept.before }, draft: { questions: kept.questions } }, NOW)).toMatchObject({ ok: true });
    expect((await brief(id)).values.description).toBe(first.values.description);
    const saved = (await auditEvents()).filter((e) => e.action === "communication_request.brief_saved");
    expect(saved.map((e) => e.details)).toEqual([{ aiDraft: true }, { aiDraft: true }, { aiDraft: false }]);
  });

  it("refuses kept questions that are not ours", async () => {
    const id = await asked();
    const b = await brief(id);
    const q = { question: "Which?", answer: "" };
    for (const questions of [[q, q, q, q], [{ question: "x".repeat(141), answer: "" }], [{ question: "Which?", answer: "x".repeat(201) }]])
      expect(await saveBrief(lead, b.design.jobId, { version: b.design.version, values: b.values, draft: { questions } }, NOW)).toMatchObject(code("invalid_input"));
  });

  it("keeps each answered question word for word, and new ones fill the room left", async () => {
    use();
    const id = await asked();
    const result = await draft(id, lead, [{ question: "What goes on the back?", answer: "More events. No ads." }, { question: "Unanswered?", answer: "" }]);
    if (!result.ok) throw new Error(result.error.message);
    expect(result.data.description).toContain("What goes on the back? More events. No ads.");
    expect(result.data.questions).toEqual([{ question: "What goes on the back?", answer: "More events. No ads." }, { question: "About how much has to fit?", answer: "" }, { question: "Which logo and colors should they use?", answer: "" }]);
  });

  it("is counted before the call, fails with one message and logs only a code", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    use({ draftBrief: async () => { throw new AiDraftError("timeout"); } });
    const id = await asked();
    expect(await draft(id)).toMatchObject({ error: { code: "ai_failed", message: DRAFT_FAILED } });
    expect(log.mock.calls).toEqual([["communications.brief_draft_failed", { code: "timeout" }]]);
    log.mockRestore();
    expect((await drafted()).map((e) => e.details)).toEqual([{ jobId: (await design(id)).jobId, answers: 0 }]);
  });

  it("stops at 12 a day for one request and 30 an hour for one person", async () => {
    use();
    // Real time, as the events are stamped with it.
    const now = new Date();
    const ids = [await asked(), await asked(), await asked()];
    for (let i = 0; i < 12; i++) expect(await draft(ids[0], lead, [], now)).toMatchObject({ ok: true });
    expect(await draft(ids[0], lead, [], now)).toMatchObject({ error: { code: "rate_limited", message: DRAFT_LIMIT } });
    expect(await draft(ids[0], maker, [], now)).toMatchObject(code("rate_limited"));
    for (let i = 0; i < 12; i++) expect(await draft(ids[1], lead, [], now)).toMatchObject({ ok: true });
    for (let i = 0; i < 6; i++) expect(await draft(ids[2], lead, [], now)).toMatchObject({ ok: true });
    expect(await draft(ids[2], lead, [], now)).toMatchObject(code("rate_limited"));
    expect(await draft(ids[2], maker, [], now)).toMatchObject({ ok: true });
    expect(await drafted()).toHaveLength(31);
  });

  it("records no words", async () => {
    use();
    const id = await asked();
    await draft(id);
    const events = JSON.stringify(await auditEvents());
    for (const word of ["Secret neighbors", "people take home", "Which logo"]) expect(events).not.toContain(word);
  });
});
