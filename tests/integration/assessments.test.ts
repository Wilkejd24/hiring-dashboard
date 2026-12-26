import { APPLY_CONTACT, splitName } from "./apply-contact";
import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { POST as applyRoute } from "@/app/(apply)/jobs/[roleId]/apply/send/route";
import { POST as stepRoute } from "@/app/(apply)/my/steps/[stepId]/route";
import { getApplicantPage } from "@/src/access/applicant";
import { recordAssessment } from "@/src/access/assessments";
import { getApplication } from "@/src/access/candidates";
import { issueDocumentLink } from "@/src/access/document-links"; import { listDocuments } from "@/src/access/documents";
import { INTAKE_CONFIRMATION } from "@/src/access/public";
import { getRole, updateRolePublic } from "@/src/access/roles";
import { reopenStep, saveSteps, sendStep } from "@/src/access/steps";
import { message } from "@/src/comms/schema";
import { document, documentText } from "@/src/core/schema";
import { checkResultFile } from "@/src/core/document-types";
import { checkIntroVideo } from "@/src/hiring/answers";
import {
  assessmentKeys,
  assessmentSources,
  assessmentSummary,
  CLIFTON_THEMES,
  WORKING_GENIUS_TYPES,
} from "@/src/hiring/assessments";
import { checkAssessments, isAdjacentWing } from "@/src/hiring/assessment-form";
import { listHistoryTx } from "@/src/hiring/history-list";
import { application, applicationHistory, assessmentResult, candidateStep, stepSubmission } from "@/src/hiring/schema";
import { stepKinds, type CandidateStep } from "@/src/hiring/setup-definition";
import { stepRefusals } from "@/src/hiring/step-submit";
import { setAfterResponseForTests, type AfterResponseTask } from "@/src/http/after-response";
import { setHumanCheckForTests } from "@/src/platform/captcha";
import { getDb } from "@/src/platform/db";
import { memoryFileStore, setFileStoreForTests, type FileStore } from "@/src/platform/files";
import { actorFor, addUser, auditEvents, clearEmails, nonIdDetails, openRole, readEmails, resetDatabase } from "./helpers";
import { TEST_BASE_URL } from "./test-env";

/** Story 4.4: intro video and assessments (E04-REQ-25, 33..40, INV-8, INV-9). */

const PDF = new TextEncoder().encode("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n");
const SAM = { name: "Samantha Quillfeather", email: "sam.quillfeather@example.org" };
const LINK = /https?:\/\/\S+\/my\/open\/([A-Za-z0-9_-]{43})/;
const LOOM = "https://www.loom.com/share/x";

// Results, notes, links and file names that must never reach logs or audit rows (E04-REQ-40).
const SECRETS = {
  videoNote: "Filmed at the lake marmoset",
  formNotes: "Took it at seminary okapi",
  stepNotes: "From my coach quokka",
  staffNotes: "Brought it to the interview narwhal",
  otherName: "Myers zebrafinch",
  otherResult: "INFJ axolotl",
  pdfName: "strengths report pangolin.pdf",
  pngName: "disc chart capybara.png",
  docxName: "results wombat.docx",
};

const ENUMS = new Set<string>([
  ...stepKinds,
  ...stepRefusals,
  ...assessmentKeys,
  ...assessmentSources,
  "public",
  "system",
  "applicant",
  "step_sent",
  "acknowledgment",
  "candidate_step.manage",
  "role.manage",
  "<5m",
  "unknown",
  "invalid_input",
  "file",
  "applied",
  "application/pdf",
  "image/png",
  "inline",
  "attachment",
]);

const step = (kind: "intro_video" | "assessments", openOnApply = false): CandidateStep => ({
  id: uuidv7(),
  kind,
  title: kind === "intro_video" ? "Intro video" : "Assessments",
  instructions: "",
  openOnApply,
});

function pdfOf(size: number): Uint8Array {
  const bytes = new Uint8Array(size).fill(0x20);
  bytes.set(PDF);
  return bytes;
}
function pngOf(size: number): Uint8Array {
  const bytes = new Uint8Array(size);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return bytes;
}
const DOCX = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0]);
const fileOf = (bytes: Uint8Array, name: string) => new File([bytes as Uint8Array<ArrayBuffer>], name);

async function multipart(form: FormData) {
  const encoded = new Request("http://x/", { method: "POST", body: form });
  return { type: encoded.headers.get("content-type")!, body: new Uint8Array(await encoded.arrayBuffer()) };
}

async function apply(roleId: string, extra: Record<string, string> = {}, files: Record<string, File> = {}, who = SAM) {
  const form = new FormData();
  for (const [k, v] of Object.entries({ ...APPLY_CONTACT, ...splitName(who.name), email: who.email, ...extra })) form.set(k, v);
  form.set("resume", fileOf(PDF, "resume.pdf"));
  for (const [k, f] of Object.entries(files)) form.set(k, f);
  const { type, body } = await multipart(form);
  const response = await applyRoute(
    new Request(`${TEST_BASE_URL}/jobs/${roleId}/apply/send`, {
      method: "POST",
      headers: { host: "localhost:3000", origin: TEST_BASE_URL, "content-type": type, "content-length": String(body.byteLength), "cf-connecting-ip": "203.0.113.9" },
      body,
    }),
    { params: Promise.resolve({ roleId }) },
  );
  return { status: response.status, body: await response.json() };
}

async function postJson(stepId: string, payload: unknown, token: string) {
  const text = JSON.stringify(payload);
  const response = await stepRoute(
    new Request(`${TEST_BASE_URL}/my/steps/${stepId}`, {
      method: "POST",
      headers: {
        host: "localhost:3000",
        origin: TEST_BASE_URL,
        "content-type": "application/json",
        "content-length": String(new TextEncoder().encode(text).byteLength),
        cookie: `hd_applicant=${token}`,
      },
      body: text,
    }),
    { params: Promise.resolve({ stepId }) },
  );
  return { status: response.status, body: await response.json() };
}

async function postAssessments(stepId: string, fields: Record<string, string>, files: Record<string, File>, token: string) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  for (const [k, f] of Object.entries(files)) form.set(k, f);
  const { type, body } = await multipart(form);
  const response = await stepRoute(
    new Request(`${TEST_BASE_URL}/my/steps/${stepId}`, {
      method: "POST",
      headers: { host: "localhost:3000", origin: TEST_BASE_URL, "content-type": type, "content-length": String(body.byteLength), cookie: `hd_applicant=${token}` },
      body,
    }),
    { params: Promise.resolve({ stepId }) },
  );
  return { status: response.status, body: await response.json() };
}

describe("story 4.4: the assessments module (pure)", () => {
  it("D2: the fixed five, the 34 CliftonStrengths themes and the six Working Genius types", () => {
    expect(assessmentKeys).toEqual(["enneagram", "disc", "working_genius", "clifton_strengths", "other"]);
    expect(new Set(CLIFTON_THEMES).size).toBe(34);
    expect(WORKING_GENIUS_TYPES).toHaveLength(6);
  });

  it("Enneagram wings are adjacent (9 and 1 too); DISC secondary differs; Working Genius at most 2 a group, none in two groups; CliftonStrengths top 5 distinct", () => {
    expect(isAdjacentWing(4, 5)).toBe(true);
    expect(isAdjacentWing(9, 1)).toBe(true);
    expect(isAdjacentWing(1, 9)).toBe(true);
    expect(isAdjacentWing(4, 6)).toBe(false);
    expect(checkAssessments({ a_enneagram_type: "4", a_enneagram_wing: "5" })).toEqual({
      ok: true,
      results: [{ assessment: "enneagram", otherName: null, fields: { type: 4, wing: 5 }, notes: null, hasFile: false }],
    });
    expect(checkAssessments({ a_enneagram_type: "10" })).toMatchObject({ ok: false, fields: { a_enneagram_type: expect.any(String) } });
    expect(checkAssessments({ a_enneagram_type: "4", a_enneagram_wing: "7" })).toMatchObject({ ok: false, fields: { a_enneagram_wing: expect.stringContaining("3 or 5") } });
    expect(checkAssessments({ a_enneagram_wing: "5" })).toMatchObject({ ok: false, fields: { a_enneagram_wing: expect.any(String) } });
    expect(checkAssessments({ a_disc_primary: "X" })).toMatchObject({ ok: false, fields: { a_disc_primary: expect.any(String) } });
    expect(checkAssessments({ a_disc_primary: "D", a_disc_secondary: "D" })).toMatchObject({ ok: false, fields: { a_disc_secondary: expect.any(String) } });
    expect(checkAssessments({ a_working_genius_geniuses_1: "Wonder", a_working_genius_geniuses_2: "Invention", a_working_genius_geniuses_3: "Tenacity" })).toMatchObject({
      ok: false,
      fields: { a_working_genius_geniuses: "Choose at most 2." },
    });
    expect(checkAssessments({ a_working_genius_geniuses_1: "Wonder", a_working_genius_frustrations_1: "Wonder" })).toMatchObject({
      ok: false,
      fields: { a_working_genius_frustrations: expect.stringContaining("Wonder") },
    });
    expect(checkAssessments({ a_clifton_strengths_themes_1: "Achiever", a_clifton_strengths_themes_2: "Juggling" })).toMatchObject({
      ok: false,
      fields: { a_clifton_strengths_themes: "Choose from the 34 CliftonStrengths themes." },
    });
    expect(checkAssessments({ a_clifton_strengths_themes_1: "Woo", a_clifton_strengths_themes_2: "Woo" })).toMatchObject({ ok: false });
    // Gaps would renumber ranks silently: refused.
    expect(checkAssessments({ a_clifton_strengths_themes_1: "Achiever", a_clifton_strengths_themes_3: "Learner", a_clifton_strengths_themes_5: "Woo" })).toEqual({
      ok: false,
      fields: { a_clifton_strengths_themes: "Fill in the themes in order, without gaps." },
    });
    // "Other" needs a name once it has anything; notes only and a file only count as results; nothing at all is not stored.
    expect(checkAssessments({ a_other_result: "INFJ" })).toMatchObject({ ok: false, fields: { a_other_name: "Name the assessment." } });
    expect(checkAssessments({ a_disc_notes: "Lost the report" })).toMatchObject({ ok: true, results: [{ assessment: "disc", fields: {}, notes: "Lost the report" }] });
    expect(checkAssessments({}, new Set(["clifton_strengths"]))).toMatchObject({ ok: true, results: [{ assessment: "clifton_strengths", hasFile: true }] });
    expect(checkAssessments({ a_enneagram_type: "", a_disc_notes: "  " })).toEqual({ ok: true, results: [] });
    expect(checkAssessments({ a_other_name: "x".repeat(81), a_other_result: "y" })).toMatchObject({ ok: false, fields: { a_other_name: expect.any(String) } });
    expect(checkAssessments({ a_other_name: "MBTI", a_other_result: "y".repeat(501) })).toMatchObject({ ok: false, fields: { a_other_result: expect.any(String) } });
    expect(checkAssessments({ a_disc_notes: "n".repeat(2001) })).toMatchObject({ ok: false, fields: { a_disc_notes: expect.any(String) } });
    expect(assessmentSummary("working_genius", { geniuses: ["Wonder", "Invention"] })).toBe("Working geniuses: Wonder, Invention");
  });

  it("E04-REQ-33: an intro video is one https link (≤ 2,000 chars) with an optional note", () => {
    expect(checkIntroVideo(LOOM, " Hi ")).toEqual({ ok: true, url: LOOM, note: "Hi" });
    expect(checkIntroVideo("http://www.loom.com/share/x", "")).toMatchObject({ ok: false, fields: { url: "Use a link that starts with https://." } });
    expect(checkIntroVideo("javascript:alert(1)", "")).toMatchObject({ ok: false, fields: { url: "Use a link that starts with https://." } });
    expect(checkIntroVideo(`https://example.org/${"a".repeat(2000)}`, "")).toMatchObject({ ok: false, fields: { url: expect.stringContaining("2,001") } });
    expect(checkIntroVideo("", "")).toMatchObject({ ok: false, fields: { url: expect.any(String) } });
    expect(checkIntroVideo("https://user:pw@example.org/v", "")).toMatchObject({ ok: false });
  });

  it("E04-REQ-34: result files are PDF, JPEG or PNG up to 10 MB, refused naming the file", () => {
    expect(checkResultFile("r.pdf", PDF.byteLength, PDF)).toMatchObject({ ok: true, mediaType: "application/pdf" });
    expect(checkResultFile("big.png", 12 * 1024 * 1024, pngOf(16))).toMatchObject({ ok: false, message: '"big.png" is larger than the 10 MB limit.' });
    expect(checkResultFile("r.docx", DOCX.byteLength, DOCX)).toMatchObject({ ok: false, message: '"r.docx" isn\'t a PDF, JPEG or PNG file.' });
  });
});

describe("story 4.4: intro video and assessments", () => {
  let tasks: AfterResponseTask[];
  let logs: MockInstance[];
  let store: ReturnType<typeof memoryFileStore>;
  const tokens: string[] = [];

  beforeEach(async () => {
    await resetDatabase();
    await clearEmails();
    store = memoryFileStore();
    setFileStoreForTests(store);
    setHumanCheckForTests(async () => "skipped");
    tasks = [];
    setAfterResponseForTests((task) => tasks.push(task));
    logs = (["error", "warn", "log", "info"] as const).map((m) => vi.spyOn(console, m));
    tokens.length = 0;
  });

  afterEach(async () => {
    // E04-REQ-40: no results, notes, links, file names, token or email in logs or audit rows; no token in stored messages.
    const printed = JSON.stringify(logs.flatMap((l) => l.mock.calls));
    const audit = JSON.stringify(await auditEvents());
    const messages = JSON.stringify(await getDb().select().from(message));
    for (const secret of [...Object.values(SECRETS), LOOM, "loom.com", "Achiever", "4 wing 5", SAM.email, SAM.name]) {
      expect(printed).not.toContain(secret);
      expect(audit).not.toContain(secret);
    }
    for (const t of tokens) {
      expect(printed).not.toContain(t);
      expect(audit).not.toContain(t);
      expect(messages).not.toContain(t);
    }
    // AD-15: ids, enum values and counts only (a refused form lists its field names: `a_<key>_<field>`, `q_<id>`).
    const ours = /^(candidate_step\.|assessment\.|application\.(applied|viewed)$|intake\.refused$|document\.(previewed|downloaded)$)/;
    for (const event of (await auditEvents()).filter((e) => ours.test(e.action))) {
      const details = JSON.parse(JSON.stringify(event.details).replace(/"a_[a-z_]+"/g, '"file"')) as Record<string, unknown>;
      expect(nonIdDetails(details, ENUMS), event.action).toEqual([]);
    }
    for (const l of logs) l.mockRestore();
    setFileStoreForTests(null);
    setHumanCheckForTests(null);
    setAfterResponseForTests(null);
  });

  async function runTasks() {
    const pending = tasks.splice(0);
    for (const t of pending) await t();
  }

  async function lastToken(to = SAM.email): Promise<string> {
    const found = (await readEmails()).filter((e) => e.to === to).map((e) => e.text.match(LINK)?.[1]).filter((t): t is string => Boolean(t));
    for (const t of found) if (!tokens.includes(t)) tokens.push(t);
    const token = found.at(-1);
    if (!token) throw new Error("no link emailed");
    return token;
  }

  async function people() {
    const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
    const interviewer = actorFor(await addUser({ email: "iv@example.org", name: "Ivo Interviewer", appRole: "interviewer" }));
    return { hm, interviewer };
  }

  /** An Open, listed role with an intro video and an assessments step. */
  async function listedRole(title = "Youth Pastor") {
    const { hm, interviewer } = await people();
    const role = await openRole(hm, title);
    expect((await updateRolePublic(hm, role.id, { publicDescription: "Lead our youth.", takesApplications: true })).ok).toBe(true);
    const steps = [step("intro_video"), step("assessments")];
    expect((await saveSteps(hm, role.id, { candidateSteps: steps, formQuestions: [] })).ok).toBe(true);
    return { hm, interviewer, role, steps };
  }

  async function setup(extra: Record<string, string> = {}, files: Record<string, File> = {}) {
    const ctx = await listedRole();
    expect(await apply(ctx.role.id, extra, files)).toEqual({ status: 200, body: { ok: true, message: INTAKE_CONFIRMATION } });
    const [app] = await getDb().select().from(application).where(eq(application.roleId, ctx.role.id));
    return { ...ctx, applicationId: app.id };
  }

  async function sendAndOpen(hm: Parameters<typeof sendStep>[0], applicationId: string, stepId: string) {
    expect((await sendStep(hm, applicationId, stepId)).ok).toBe(true);
    await runTasks();
    return lastToken();
  }

  it("E04-REQ-25: the form offers the five, all optional: leaving all blank applies fine and records nothing", async () => {
    const { applicationId } = await setup({ a_enneagram_type: "", a_disc_primary: "", a_other_name: "" });
    expect(await getDb().select().from(assessmentResult)).toEqual([]);
    expect((await auditEvents()).find((e) => e.action === "application.applied")!.details).toMatchObject({ applicationId, assessmentCount: 0, resultFileCount: 0, documentCount: 1 });
  });

  it("E04-REQ-34: Enneagram 4 wing 5 on the form, nothing else: one result source form, shown on the profile", async () => {
    const { hm, applicationId } = await setup({ a_enneagram_type: "4", a_enneagram_wing: "5", a_enneagram_notes: SECRETS.formNotes });
    const rows = await getDb().select().from(assessmentResult);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ applicationId, assessment: "enneagram", fields: { type: 4, wing: 5 }, notes: SECRETS.formNotes, source: "form", recordedBy: null, documentId: null, supersededAt: null });
    expect((await auditEvents()).find((e) => e.action === "application.applied")!.details).toMatchObject({ assessmentCount: 1, resultFileCount: 0 });
    const profile = await getApplication(hm, applicationId);
    expect(profile!.assessments).toEqual([expect.objectContaining({ assessment: "enneagram", fields: { type: 4, wing: 5 }, source: "form", supersededAt: null, document: null })]);
    expect(assessmentSummary(profile!.assessments[0].assessment, profile!.assessments[0].fields)).toBe("4 wing 5");
  });

  it("E04-REQ-34: bad values on the form are a 400 with a field message, and nothing is stored", async () => {
    const { role } = await listedRole();
    const bad: [Record<string, string>, string][] = [
      [{ a_working_genius_geniuses_1: "Wonder", a_working_genius_geniuses_2: "Invention", a_working_genius_geniuses_3: "Tenacity" }, "a_working_genius_geniuses"],
      [{ a_clifton_strengths_themes_1: "Achiever", a_clifton_strengths_themes_2: "Juggling" }, "a_clifton_strengths_themes"],
      [{ a_enneagram_type: "10" }, "a_enneagram_type"],
      [{ a_disc_primary: "X" }, "a_disc_primary"],
      [{ a_enneagram_type: "4", a_enneagram_wing: "7" }, "a_enneagram_wing"],
    ];
    for (const [fields, key] of bad) {
      const answer = await apply(role.id, fields);
      expect(answer.status, key).toBe(400);
      expect(answer.body.error.fields[key], key).toEqual(expect.any(String));
    }
    expect(await getDb().select().from(application)).toEqual([]);
    expect(await getDb().select().from(assessmentResult)).toEqual([]);
    expect(store.keys()).toEqual([]);
    expect((await auditEvents()).filter((e) => e.action === "intake.refused").map((e) => e.details.reason)).toEqual(Array(5).fill("invalid_input"));
  });

  it("E04-REQ-34: a 3 MB PDF on the form is attached as a document linked to the result; a 12 MB PNG and a .docx are refused naming the file, nothing stored", async () => {
    const { role } = await listedRole();
    const big = await apply(role.id, { a_disc_primary: "D" }, { a_disc_file: fileOf(pngOf(12 * 1024 * 1024), SECRETS.pngName) });
    expect(big.status).toBe(400);
    expect(big.body.error.fields.a_disc_file).toBe(`"${SECRETS.pngName}" is larger than the 10 MB limit.`);
    const docx = await apply(role.id, {}, { a_other_file: fileOf(DOCX, SECRETS.docxName), a_other_name: SECRETS.otherName } as never);
    expect(docx.status).toBe(400);
    expect(docx.body.error.fields.a_other_file).toBe(`"${SECRETS.docxName}" isn't a PDF, JPEG or PNG file.`);
    expect(await getDb().select().from(application)).toEqual([]);
    expect(store.keys()).toEqual([]);
    expect((await auditEvents()).filter((e) => e.action === "intake.refused").map((e) => e.details.reason)).toEqual(["file", "file"]);

    const ok = await apply(role.id, { a_clifton_strengths_themes_1: "Achiever" }, { a_clifton_strengths_file: fileOf(pdfOf(3 * 1024 * 1024), SECRETS.pdfName) });
    expect(ok.status).toBe(200);
    const [result] = await getDb().select().from(assessmentResult);
    expect(result).toMatchObject({ assessment: "clifton_strengths", source: "form", documentId: expect.any(String) });
    const [doc] = await getDb().select().from(document).where(eq(document.id, result.documentId!));
    expect(doc).toMatchObject({ fileName: SECRETS.pdfName, mediaType: "application/pdf", uploadedBy: null, sizeBytes: 3 * 1024 * 1024 });
    expect(store.keys()).toHaveLength(2); // the resume and the result file
    expect((await auditEvents()).find((e) => e.action === "application.applied")!.details).toMatchObject({ assessmentCount: 1, resultFileCount: 1, documentCount: 2 });
  });

  it("the form takes at most 7 files", async () => {
    const { role } = await listedRole();
    const files: Record<string, File> = { coverLetter: fileOf(PDF, "c.pdf") };
    for (const k of assessmentKeys) files[`a_${k}_file`] = fileOf(PDF, `${k}.pdf`);
    files.extra = fileOf(PDF, "x.pdf");
    expect(await apply(role.id, {}, files)).toMatchObject({ status: 400, body: { ok: false, error: { code: "too_many_files" } } });
    expect(await getDb().select().from(application)).toEqual([]);
  });

  it("E04-REQ-33: the intro video step: bad links are field messages; an https Loom link with a note completes it; the profile shows a new-tab link and the note", async () => {
    const { hm, steps, applicationId } = await setup();
    const [video] = steps;
    const token = await sendAndOpen(hm, applicationId, video.id);
    for (const [url, message] of [
      ["http://www.loom.com/share/x", "Use a link that starts with https://."],
      ["javascript:alert(1)", "Use a link that starts with https://."],
      [`https://www.loom.com/share/${"x".repeat(2000)}`, "Keep the link under 2,001 characters."],
    ] as const) {
      expect(await postJson(video.id, { kind: "intro_video", url, note: SECRETS.videoNote }, token)).toEqual({
        status: 400,
        body: { ok: false, error: { code: "invalid_input", message: "Check the highlighted fields.", fields: { url: message } } },
      });
    }
    expect(await getDb().select().from(stepSubmission)).toEqual([]);
    expect(await postJson(video.id, { kind: "intro_video", url: LOOM, note: SECRETS.videoNote }, token)).toEqual({ status: 200, body: { ok: true } });
    const [row] = await getDb().select().from(candidateStep).where(eq(candidateStep.stepId, video.id));
    expect(row).toMatchObject({ status: "completed", kind: "intro_video" });
    const [submission] = await getDb().select().from(stepSubmission);
    expect(submission.content).toEqual({ kind: "intro_video", url: LOOM, note: SECRETS.videoNote });
    const profile = await getApplication(hm, applicationId);
    expect(profile!.steps[0]).toMatchObject({ state: "completed", submissions: [{ video: { url: LOOM, note: SECRETS.videoNote }, answers: [], results: [] }] });
    const page = await getApplicantPage(token, { ip: null });
    expect(page.state === "ok" && page.view.steps[0]).toMatchObject({ state: "sent", video: { url: LOOM, note: SECRETS.videoNote } });
    expect((await auditEvents()).find((e) => e.action === "candidate_step.submitted" && e.outcome === "allowed")!.details).toMatchObject({ kind: "intro_video", stepId: video.id });
    // Final once sent (D9).
    expect(await postJson(video.id, { kind: "intro_video", url: LOOM, note: "" }, token)).toMatchObject({ status: 409, body: { error: { code: "step_completed" } } });
    // The role list counts it.
    expect((await getRole(hm, profile!.role.id))!.stepCounts[applicationId]).toEqual({ completed: 1, total: 2, sent: 0 });
  });

  it("E04-REQ-34: the assessments step: CliftonStrengths top 5 and a PDF complete it; results source step; the file is a document of the application", async () => {
    const { hm, steps, applicationId } = await setup();
    const assess = steps[1];
    const token = await sendAndOpen(hm, applicationId, assess.id);
    const top5 = ["Achiever", "Learner", "Strategic", "Relator", "Input"];
    // Nothing filled in: refused, nothing stored.
    expect(await postAssessments(assess.id, {}, {}, token)).toMatchObject({ status: 400, body: { error: { code: "invalid_input" } } });
    // A bad file: refused naming it, nothing stored.
    expect(await postAssessments(assess.id, { a_disc_primary: "D" }, { a_disc_file: fileOf(DOCX, SECRETS.docxName) }, token)).toMatchObject({
      status: 400,
      body: { error: { fields: { a_disc_file: `"${SECRETS.docxName}" isn't a PDF, JPEG or PNG file.` } } },
    });
    expect(store.keys()).toHaveLength(1); // the resume only
    const fields = Object.fromEntries(top5.map((t, i) => [`a_clifton_strengths_themes_${i + 1}`, t]));
    const answer = await postAssessments(assess.id, { ...fields, a_clifton_strengths_notes: SECRETS.stepNotes }, { a_clifton_strengths_file: fileOf(PDF, SECRETS.pdfName) }, token);
    expect(answer).toEqual({ status: 200, body: { ok: true } });
    const [row] = await getDb().select().from(candidateStep).where(eq(candidateStep.stepId, assess.id));
    expect(row.status).toBe("completed");
    const results = await getDb().select().from(assessmentResult);
    expect(results).toEqual([expect.objectContaining({ assessment: "clifton_strengths", fields: { themes: top5 }, notes: SECRETS.stepNotes, source: "step", documentId: expect.any(String) })]);
    const [submission] = await getDb().select().from(stepSubmission);
    expect(submission.content).toEqual({ kind: "assessments", resultIds: [results[0].id] });
    const docs = await listDocuments(hm, applicationId);
    expect(docs.map((d) => d.fileName)).toEqual(["resume.pdf", SECRETS.pdfName]);
    expect((await auditEvents()).find((e) => e.action === "candidate_step.submitted" && e.outcome === "allowed")!.details).toMatchObject({ kind: "assessments", assessmentCount: 1, fileCount: 1 });
    const history = await getDb().transaction((tx) => listHistoryTx(tx, applicationId));
    expect(history.find((h) => h.kind === "step_submitted")!.to).toBe("Assessments");
    expect(history.find((h) => h.kind === "document_added" && h.to === SECRETS.pdfName)!.actorUserId).toBeNull();
    // The profile's step shows the results; the applicant's page shows what they sent.
    const profile = await getApplication(hm, applicationId);
    expect(profile!.steps[1].submissions[0].results.map((r) => r.id)).toEqual([results[0].id]);
    const page = await getApplicantPage(token, { ip: null });
    expect(page.state === "ok" && page.view.steps[1]).toMatchObject({ state: "sent", results: [{ title: "CliftonStrengths", summary: top5.join(", "), hasFile: true }] });
  });

  it("E04-REQ-35, 37: the hiring manager records DISC D/I, then corrects it to I/S: the first is superseded, history and events twice", async () => {
    const { hm, applicationId } = await setup();
    const first = await recordAssessment(hm, applicationId, { assessment: "disc", fields: { a_disc_primary: "D", a_disc_secondary: "I", a_disc_notes: SECRETS.staffNotes } });
    expect(first).toMatchObject({ ok: true, data: { assessment: "disc", supersededCount: 0 } });
    const second = await recordAssessment(hm, applicationId, { assessment: "disc", fields: { a_disc_primary: "I", a_disc_secondary: "S" } });
    expect(second).toMatchObject({ ok: true, data: { assessment: "disc", supersededCount: 1 } });
    const rows = await getDb().select().from(assessmentResult);
    expect(rows).toHaveLength(2);
    const old = rows.find((r) => r.id === (first.ok ? first.data.resultId : ""))!;
    const current = rows.find((r) => r.id === (second.ok ? second.data.resultId : ""))!;
    expect(old.supersededAt).not.toBeNull();
    expect(old.fields).toEqual({ primary: "D", secondary: "I" });
    expect(current).toMatchObject({ supersededAt: null, fields: { primary: "I", secondary: "S" }, source: "staff", recordedBy: hm.userId });
    const history = await getDb().select().from(applicationHistory).where(eq(applicationHistory.applicationId, applicationId));
    expect(history.filter((h) => h.kind === "assessment_recorded").map((h) => [h.actorUserId, h.toValue])).toEqual([
      [hm.userId, "DISC"],
      [hm.userId, "DISC"],
    ]);
    const shown = await getDb().transaction((tx) => listHistoryTx(tx, applicationId));
    expect(shown.filter((h) => h.kind === "assessment_recorded").map((h) => h.to)).toEqual(["DISC", "DISC"]);
    const events = (await auditEvents()).filter((e) => e.action === "assessment.recorded");
    expect(events.map((e) => [e.outcome, e.actorUserId, e.details.assessment, e.details.source, e.details.supersededCount])).toEqual([
      ["allowed", hm.userId, "disc", "staff", 0],
      ["allowed", hm.userId, "disc", "staff", 1],
    ]);
    // Bad values and an empty result are field messages; nothing stored.
    expect(await recordAssessment(hm, applicationId, { assessment: "disc", fields: { a_disc_primary: "S", a_disc_secondary: "S" } })).toMatchObject({ ok: false, error: { fields: { a_disc_secondary: expect.any(String) } } });
    expect(await recordAssessment(hm, applicationId, { assessment: "disc", fields: {} })).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    expect(await recordAssessment(hm, applicationId, { assessment: "mbti", fields: {} })).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    expect(await getDb().select().from(assessmentResult)).toHaveLength(2);
  });

  it("E04-REQ-36: results from the form, the step and staff: the current per assessment with source and date, earlier ones kept, files by a 5-minute link", async () => {
    const { hm, steps, applicationId } = await setup(
      { a_enneagram_type: "4", a_other_name: SECRETS.otherName, a_other_result: SECRETS.otherResult },
      { a_enneagram_file: fileOf(PDF, SECRETS.pdfName) },
    );
    const token = await sendAndOpen(hm, applicationId, steps[1].id);
    expect((await postAssessments(steps[1].id, { a_enneagram_type: "4", a_enneagram_wing: "3" }, {}, token)).status).toBe(200);
    expect((await recordAssessment(hm, applicationId, { assessment: "working_genius", fields: { a_working_genius_geniuses_1: "Wonder", a_working_genius_competencies_1: "Tenacity" } })).ok).toBe(true);
    const profile = await getApplication(hm, applicationId);
    const live = profile!.assessments.filter((r) => r.supersededAt === null);
    expect(live.map((r) => [r.assessment, r.source]).sort()).toEqual([
      ["enneagram", "step"],
      ["other", "form"],
      ["working_genius", "staff"],
    ]);
    expect(live.find((r) => r.assessment === "working_genius")!.recordedByName).toBe("Hana Manager");
    const earlier = profile!.assessments.filter((r) => r.supersededAt !== null);
    expect(earlier).toEqual([expect.objectContaining({ assessment: "enneagram", source: "form", document: { id: expect.any(String), fileName: SECRETS.pdfName, mediaType: "application/pdf", sizeBytes: expect.any(Number) } })]);
    expect((await auditEvents()).filter((e) => e.action === "application.viewed").at(-1)!.details).toMatchObject({ assessmentCount: 3 });
    const link = await issueDocumentLink(hm, earlier[0].document!.id, "attachment");
    expect(link).toMatchObject({ ok: true, data: { url: expect.stringMatching(/^\/files\//) } });
    if (link.ok) expect(link.data.expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(5 * 60 * 1000 + 1000);
    // "Other" with another name is its own result, not a correction.
    expect((await recordAssessment(hm, applicationId, { assessment: "other", fields: { a_other_name: "StrengthsFinder 1.0", a_other_result: "Maximizer" } })).ok).toBe(true);
    expect((await getDb().select().from(assessmentResult)).filter((r) => r.assessment === "other" && r.supersededAt === null)).toHaveLength(2);
  });

  it("E04-REQ-39: an interviewer recording a result is refused and recorded; the interviewer reads results", async () => {
    const { interviewer, applicationId } = await setup({ a_disc_primary: "C" });
    expect(await recordAssessment(interviewer, applicationId, { assessment: "disc", fields: { a_disc_primary: "D" } })).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect((await auditEvents()).filter((e) => e.action === "assessment.recorded").map((e) => [e.outcome, e.actorUserId])).toEqual([["refused", interviewer.userId]]);
    expect(await getDb().select().from(assessmentResult)).toHaveLength(1);
    const profile = await getApplication(interviewer, applicationId);
    expect(profile!.assessments.map((r) => [r.assessment, r.fields])).toEqual([["disc", { primary: "C" }]]);
  });

  it("INV-8: an applicant posting to another application's step is refused (unknown_step); nothing stored, stored files deleted", async () => {
    const { hm, steps, applicationId } = await setup();
    const token = await sendAndOpen(hm, applicationId, steps[0].id);
    // Another role, another applicant's steps.
    const other = await openRole(hm, "Worship Leader");
    await updateRolePublic(hm, other.id, { publicDescription: "Lead worship.", takesApplications: true });
    const otherSteps = [step("intro_video"), step("assessments")];
    await saveSteps(hm, other.id, { candidateSteps: otherSteps, formQuestions: [] });
    expect((await apply(other.id, {}, {}, { name: "Pat Other", email: "pat.other@example.org" })).status).toBe(200);
    const [otherApp] = await getDb().select().from(application).where(eq(application.roleId, other.id));
    expect((await sendStep(hm, otherApp.id, otherSteps[1].id)).ok).toBe(true);
    await runTasks();
    const keysBefore = store.keys().length;
    expect(await postJson(otherSteps[0].id, { kind: "intro_video", url: LOOM, note: "" }, token)).toMatchObject({ status: 409, body: { error: { code: "unknown_step" } } });
    expect(await postAssessments(otherSteps[1].id, { a_disc_primary: "D" }, { a_disc_file: fileOf(PDF, SECRETS.pdfName) }, token)).toMatchObject({
      status: 409,
      body: { error: { code: "unknown_step" } },
    });
    expect(store.keys()).toHaveLength(keysBefore);
    expect(await getDb().select().from(stepSubmission)).toEqual([]);
    expect(await getDb().select().from(assessmentResult)).toEqual([]);
    expect(
      (await auditEvents()).filter((e) => e.action === "candidate_step.submitted").map((e) => [e.outcome, e.details.rule, e.details.applicationId]),
    ).toEqual([
      ["refused", "unknown_step", applicationId],
      ["refused", "unknown_step", applicationId],
    ]);
    // A dead link stores nothing either.
    expect(await postAssessments(steps[1].id, { a_disc_primary: "D" }, { a_disc_file: fileOf(PDF, SECRETS.pdfName) }, "x".repeat(43))).toMatchObject({ status: 403 });
    expect(store.keys()).toHaveLength(keysBefore);
  });

  it("an assessments step sent with the other kind's form, and a step not sent, are refused", async () => {
    const { hm, steps, applicationId } = await setup();
    const token = await sendAndOpen(hm, applicationId, steps[0].id);
    expect(await postAssessments(steps[0].id, { a_disc_primary: "D" }, {}, token)).toMatchObject({ status: 409, body: { error: { code: "step_not_answerable" } } });
    expect(await postAssessments(steps[1].id, { a_disc_primary: "D" }, {}, token)).toMatchObject({ status: 409, body: { error: { code: "step_not_sent" } } });
    expect(await getDb().select().from(assessmentResult)).toEqual([]);
  });

  it("E04-REQ-27: intro video and assessments steps open on apply are To do at once", async () => {
    const { hm } = await people();
    const role = await openRole(hm, "Youth Pastor");
    await updateRolePublic(hm, role.id, { publicDescription: "Lead our youth.", takesApplications: true });
    await saveSteps(hm, role.id, { candidateSteps: [step("intro_video", true), step("assessments", true)], formQuestions: [] });
    expect((await apply(role.id)).status).toBe(200);
    await runTasks();
    const token = await lastToken();
    const page = await getApplicantPage(token, { ip: null });
    expect(page.state === "ok" && page.view.steps.map((s) => [s.kind, s.state])).toEqual([
      ["intro_video", "to_do"],
      ["assessments", "to_do"],
    ]);
  });

  async function rawStepPost(stepId: string, body: Uint8Array, type: string, token: string, length = String(body.byteLength)) {
    const response = await stepRoute(
      new Request(`${TEST_BASE_URL}/my/steps/${stepId}`, {
        method: "POST",
        headers: { host: "localhost:3000", origin: TEST_BASE_URL, "content-type": type, "content-length": length, cookie: `hd_applicant=${token}` },
        body: body as Uint8Array<ArrayBuffer>,
      }),
      { params: Promise.resolve({ stepId }) },
    );
    return { status: response.status, body: await response.json() };
  }

  it("review: an assessments step takes a 3 MB PDF; over 30 MiB is 413; a named empty file and too many fields are refused; the file's text task runs", async () => {
    const { hm, steps, applicationId } = await setup();
    const token = await sendAndOpen(hm, applicationId, steps[1].id);
    expect(await postAssessments(steps[1].id, { a_disc_primary: "D" }, { a_disc_file: fileOf(new Uint8Array(0), "empty.pdf") }, token)).toMatchObject({
      status: 400,
      body: { error: { fields: { a_disc_file: '"empty.pdf" is empty.' } } },
    });
    const many = new FormData();
    for (let i = 1; i <= 61; i++) many.set(`a_clifton_strengths_themes_${i}`, "Woo");
    const encoded = await multipart(many);
    expect(await rawStepPost(steps[1].id, encoded.body, encoded.type, token)).toEqual({ status: 400, body: { ok: false, error: { code: "too_many_fields", message: "Too many assessment fields." } } });
    const tiny = await multipart(new FormData());
    expect(await rawStepPost(steps[1].id, tiny.body, tiny.type, token, String(31_457_281))).toEqual({
      status: 413,
      body: { ok: false, error: { code: "too_large", message: "Your files add up to more than 30 MB. Send fewer or smaller files." } },
    });
    tasks.length = 0;
    expect(await postAssessments(steps[1].id, { a_disc_primary: "D" }, { a_disc_file: fileOf(pdfOf(3 * 1024 * 1024), SECRETS.pdfName) }, token)).toEqual({ status: 200, body: { ok: true } });
    const [result] = await getDb().select().from(assessmentResult);
    expect(result.documentId).toEqual(expect.any(String));
    expect(tasks.length).toBeGreaterThan(0);
    await runTasks();
    expect(await getDb().select().from(documentText).where(eq(documentText.documentId, result.documentId!))).toHaveLength(1);
  });

  it("review: the apply form's 413 says the files add up to more than 30 MB; too many assessment fields is a 400", async () => {
    const { role } = await listedRole();
    const response = await applyRoute(
      new Request(`${TEST_BASE_URL}/jobs/${role.id}/apply/send`, {
        method: "POST",
        headers: { host: "localhost:3000", origin: TEST_BASE_URL, "content-type": "multipart/form-data; boundary=x", "content-length": String(31_457_281) },
        body: "--x--",
      }),
      { params: Promise.resolve({ roleId: role.id }) },
    );
    expect(response.status).toBe(413);
    expect((await response.json()).error.message).toBe("Your files add up to more than 30 MB. Send fewer or smaller files.");
    const fields: Record<string, string> = {};
    for (let i = 1; i <= 61; i++) fields[`a_clifton_strengths_themes_${i}`] = "Woo";
    expect(await apply(role.id, fields)).toMatchObject({ status: 400, body: { error: { code: "too_many_fields", message: "Too many assessment fields." } } });
    expect(await apply(role.id, { a_disc_primary: "D" }, { a_disc_file: fileOf(new Uint8Array(0), "empty.pdf") })).toMatchObject({
      status: 400,
      body: { error: { fields: { a_disc_file: '"empty.pdf" is empty.' } } },
    });
    expect(await getDb().select().from(application)).toEqual([]);
  });

  it("review: Other MBTI from the form, then staff record Other mbti: the first is superseded (supersededCount 1); history labels", async () => {
    const { hm, applicationId } = await setup({ a_other_name: "MBTI", a_other_result: SECRETS.otherResult, a_enneagram_type: "2" });
    expect(await recordAssessment(hm, applicationId, { assessment: "other", fields: { a_other_name: "mbti", a_other_result: "ENFP" } })).toMatchObject({ ok: true, data: { supersededCount: 1 } });
    expect((await getDb().select().from(assessmentResult)).filter((r) => r.assessment === "other" && r.supersededAt === null).map((r) => r.otherName)).toEqual(["mbti"]);
    expect((await recordAssessment(hm, applicationId, { assessment: "enneagram", fields: { a_enneagram_type: "3" } })).ok).toBe(true);
    const shown = await getDb().transaction((tx) => listHistoryTx(tx, applicationId));
    expect(shown.filter((h) => h.kind === "assessment_recorded").map((h) => h.to)).toEqual(["Enneagram", "Other (mbti)"]);
  });

  it("review: staff Correct keeps the corrected result's file; Correct of Other with an edited name supersedes it; a stale id is refused", async () => {
    const { hm, applicationId } = await setup(
      { a_enneagram_type: "4", a_other_name: SECRETS.otherName, a_other_result: SECRETS.otherResult },
      { a_enneagram_file: fileOf(PDF, SECRETS.pdfName) },
    );
    const rows = await getDb().select().from(assessmentResult);
    const enn = rows.find((r) => r.assessment === "enneagram")!;
    const other = rows.find((r) => r.assessment === "other")!;
    const corrected = await recordAssessment(hm, applicationId, { assessment: "enneagram", fields: { a_enneagram_type: "4", a_enneagram_wing: "3" }, corrects: enn.id });
    expect(corrected).toMatchObject({ ok: true, data: { supersededCount: 1 } });
    const [now] = await getDb().select().from(assessmentResult).where(eq(assessmentResult.id, corrected.ok ? corrected.data.resultId : ""));
    expect(now).toMatchObject({ documentId: enn.documentId, source: "staff", fields: { type: 4, wing: 3 } });
    expect(enn.documentId).toEqual(expect.any(String));
    const renamed = await recordAssessment(hm, applicationId, { assessment: "other", fields: { a_other_name: "Renamed test", a_other_result: "x" }, corrects: other.id });
    expect(renamed).toMatchObject({ ok: true, data: { supersededCount: 1 } });
    const live = (await getDb().select().from(assessmentResult)).filter((r) => r.assessment === "other" && r.supersededAt === null);
    expect(live.map((r) => r.otherName)).toEqual(["Renamed test"]);
    // The old id is no longer live: refused, nothing stored.
    expect(await recordAssessment(hm, applicationId, { assessment: "enneagram", fields: { a_enneagram_type: "5" }, corrects: enn.id })).toMatchObject({ ok: false, error: { code: "not_live" } });
    expect(await getDb().select().from(assessmentResult)).toHaveLength(4);
  });

  it("review: a step storage failure is 503 storage_failed: no keys, no results, no submission, the step still To do", async () => {
    const { hm, steps, applicationId } = await setup();
    const token = await sendAndOpen(hm, applicationId, steps[1].id);
    const failing: FileStore = { ...memoryFileStore(), put: async () => { throw new Error("storage down"); } };
    setFileStoreForTests(failing);
    expect(await postAssessments(steps[1].id, { a_disc_primary: "D" }, { a_disc_file: fileOf(PDF, SECRETS.pdfName) }, token)).toMatchObject({
      status: 503,
      body: { ok: false, error: { code: "storage_failed" } },
    });
    expect(store.keys()).toHaveLength(1); // the resume only
    expect(await getDb().select().from(assessmentResult)).toEqual([]);
    expect(await getDb().select().from(stepSubmission)).toEqual([]);
    const [row] = await getDb().select().from(candidateStep).where(eq(candidateStep.stepId, steps[1].id));
    expect(row.status).toBe("sent");
  });

  it("E04-REQ-38, 40: a step upload whose storage fails and whose cleanup fails logs under the step's own events, with no applicant data", async () => {
    const { hm, steps, applicationId } = await setup();
    const token = await sendAndOpen(hm, applicationId, steps[1].id);
    const base = memoryFileStore();
    let puts = 0;
    const failing: FileStore = {
      ...base,
      put: async (...args) => {
        puts += 1;
        if (puts === 2) throw new Error(`storage down for ${SECRETS.pngName}`);
        return base.put(...args);
      },
      delete: async (key) => {
        throw new Error(`delete failed for ${key}`);
      },
    };
    setFileStoreForTests(failing);
    const answer = await postAssessments(
      steps[1].id,
      { a_disc_primary: "D", a_enneagram_type: "4" },
      { a_disc_file: fileOf(PDF, SECRETS.pdfName), a_enneagram_file: fileOf(pngOf(16), SECRETS.pngName) },
      token,
    );
    expect(answer).toMatchObject({ status: 503, body: { ok: false, error: { code: "storage_failed" } } });
    const events = logs.flatMap((l) => l.mock.calls).map((c) => c[0]);
    expect(events).toContain("candidate_step.store_failed");
    expect(events).toContain("candidate_step.orphan_delete_failed");
    expect(events.filter((e) => typeof e === "string" && e.startsWith("intake."))).toEqual([]);
    const cleanup = logs[0].mock.calls.find((c) => c[0] === "candidate_step.orphan_delete_failed");
    expect(cleanup?.[1]).toEqual({ error: "Error" });
    const printed = JSON.stringify(logs.flatMap((l) => l.mock.calls));
    expect(printed).not.toContain("documents/");
    expect(printed).not.toContain(applicationId);
  });

  it("review: Ask again on an assessments step, resubmitted without DISC: the earlier DISC is superseded", async () => {
    const { hm, steps, applicationId } = await setup();
    const token = await sendAndOpen(hm, applicationId, steps[1].id);
    expect((await postAssessments(steps[1].id, { a_disc_primary: "D", a_enneagram_type: "1" }, {}, token)).status).toBe(200);
    expect((await reopenStep(hm, applicationId, steps[1].id)).ok).toBe(true);
    await runTasks();
    const again = await lastToken();
    expect((await postAssessments(steps[1].id, { a_enneagram_type: "2" }, {}, again)).status).toBe(200);
    const live = (await getDb().select().from(assessmentResult)).filter((r) => r.supersededAt === null);
    expect(live.map((r) => [r.assessment, r.fields])).toEqual([["enneagram", { type: 2 }]]);
  });

  it("F-R5: a staff correction stays current when the applicant's resubmitted step leaves that assessment out", async () => {
    const { hm, steps, applicationId } = await setup();
    const token = await sendAndOpen(hm, applicationId, steps[1].id);
    expect((await postAssessments(steps[1].id, { a_disc_primary: "D", a_enneagram_type: "1" }, {}, token)).status).toBe(200);
    const corrected = await recordAssessment(hm, applicationId, { assessment: "disc", fields: { a_disc_primary: "I", a_disc_secondary: "S" } });
    expect(corrected).toMatchObject({ ok: true, data: { supersededCount: 1 } });
    expect((await reopenStep(hm, applicationId, steps[1].id)).ok).toBe(true);
    await runTasks();
    expect((await postAssessments(steps[1].id, { a_enneagram_type: "2" }, {}, await lastToken())).status).toBe(200);
    const live = (await getDb().select().from(assessmentResult)).filter((r) => r.supersededAt === null);
    expect(live.map((r) => [r.assessment, r.source, r.fields]).sort()).toEqual([
      ["disc", "staff", { primary: "I", secondary: "S" }],
      ["enneagram", "step", { type: 2 }],
    ]);
  });

  it("review: a multipart post to a questionnaire step is step_not_answerable (before any field check)", async () => {
    const { hm } = await people();
    const role = await openRole(hm, "Youth Pastor");
    await updateRolePublic(hm, role.id, { publicDescription: "Lead our youth.", takesApplications: true });
    const q: CandidateStep = { id: uuidv7(), kind: "questionnaire", title: "Q", instructions: "", openOnApply: false, questions: [{ id: uuidv7(), label: "Why?", help: "", required: false, long: false }] };
    await saveSteps(hm, role.id, { candidateSteps: [q], formQuestions: [] });
    expect((await apply(role.id)).status).toBe(200);
    const [app] = await getDb().select().from(application).where(eq(application.roleId, role.id));
    const token = await sendAndOpen(hm, app.id, q.id);
    expect(await postAssessments(q.id, { a_enneagram_type: "10" }, { a_disc_file: fileOf(PDF, SECRETS.pdfName) }, token)).toMatchObject({
      status: 409,
      body: { error: { code: "step_not_answerable" } },
    });
    expect(store.keys()).toHaveLength(1);
  });
});
