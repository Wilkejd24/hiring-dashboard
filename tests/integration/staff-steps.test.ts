import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applicantStepsTx } from "@/data/hiring/step-views";
import { createShareLink } from "@/data/access/share-links";
import { filesOfTx } from "@/data/hiring/other-role";
import { linkStateTx, reviewCandidateTx, reviewDocumentTx } from "@/data/hiring/share-link-review";
import { archiveCandidate, deleteCandidate, getApplication } from "@/data/access/candidates";
import { listDocuments, uploadDocument } from "@/data/access/documents";
import { getRole } from "@/data/access/roles";
import { saveRoleTeam } from "@/data/access/role-team";
import { QUESTIONNAIRE_FILE_TYPE, recordStepForCandidate, type StaffStepPost } from "@/data/access/step-staff-record";
import { saveSteps } from "@/data/access/steps";
import { document } from "@/data/core/schema";
import { message } from "@/data/comms/schema";
import { application, candidateStep, roleSetupVersion, shareLink, stepSubmission } from "@/data/hiring/schema";
import type { CandidateStep } from "@/data/hiring/setup-definition";
import { submitStepTx } from "@/data/hiring/step-submit";
import { candidateRecordTx } from "@/data/records/candidate-export";
import { getDb } from "@/data/platform/db";
import { memoryFileStore, setFileStoreForTests } from "@/data/platform/files";
import { actorFor, addCandidateOk, addUser, auditEvents, openRole, resetDatabase } from "./helpers";

const PDF = new TextEncoder().encode("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n");
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const Q1 = { id: uuidv7(), label: "Where do you worship now zebrafinch?", help: "", required: true, long: false };
const Q2 = { id: uuidv7(), label: "Tell us about a ministry okapi", help: "", required: true, long: true };
const QUESTIONNAIRE: CandidateStep = { id: uuidv7(), kind: "questionnaire", title: "Questionnaire", instructions: "", openOnApply: false, questions: [Q1, Q2] };
const VIDEO: CandidateStep = { id: uuidv7(), kind: "intro_video", title: "Intro video", instructions: "", openOnApply: false };
const answers = (a: string, b = "") => ({ [`q_${Q1.id}`]: a, [`q_${Q2.id}`]: b });
const typed = (a: string, extra: Partial<Extract<StaffStepPost, { kind: "questionnaire" }>> = {}): StaffStepPost => ({ kind: "questionnaire", answers: answers(a), file: null, removeFile: false, ...extra });
const videoPost = (url: string): StaffStepPost => ({ kind: "intro_video", url, note: "" });

let store: ReturnType<typeof memoryFileStore>;

describe("staff record a questionnaire or intro video", () => {
  beforeEach(async () => {
    await resetDatabase();
    store = memoryFileStore();
    setFileStoreForTests(store);
  });
  afterEach(() => setFileStoreForTests(null));

  async function setup(steps: CandidateStep[] = [QUESTIONNAIRE, VIDEO]) {
    const admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
    const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
    const interviewer = actorFor(await addUser({ email: "iv@example.org", name: "Ivo Interviewer", appRole: "interviewer" }));
    const role = await openRole(hm);
    if (steps.length) expect((await saveSteps(hm, role.id, { candidateSteps: steps, formQuestions: [] })).ok).toBe(true);
    const applicationId = await addCandidateOk(hm, role.id, { name: "Sam Rivera", email: "sam@example.org" });
    return { admin, hm, interviewer, role, applicationId };
  }
  const profile = async (actor: Parameters<typeof getApplication>[0], id: string) => (await getApplication(actor, id))!;
  const applicantView = (id: string) => getDb().transaction((tx) => applicantStepsTx(tx, id));

  it("records answers on a step never sent: done, labelled, nothing sent; a required answer may be blank", async () => {
    const { hm, role, applicationId } = await setup();
    expect((await recordStepForCandidate(hm, applicationId, QUESTIONNAIRE.id, typed("Hope Chapel quokka"))).ok).toBe(true);
    const [step] = (await profile(hm, applicationId)).steps;
    expect(step).toMatchObject({ state: "completed", sentAt: null, later: false });
    expect(step.submissions[0]).toMatchObject({ addedByName: "Hana Manager", file: null });
    expect(step.submissions[0].answers.map((a) => [a.answer, a.requiredBlank ?? false])).toEqual([["Hope Chapel quokka", false], ["", true]]);
    expect((await getRole(hm, role.id))!.stepCounts[applicationId]).toMatchObject({ completed: 1, total: 2 });
    expect(await getDb().select().from(message)).toEqual([]);
    // Never asked of them, so their own page doesn't list it.
    expect((await applicantView(applicationId))[0]).toMatchObject({ state: "waiting", answers: [], questions: [] });
    const [event] = (await auditEvents()).filter((e) => e.action === "candidate_step.recorded");
    expect(JSON.stringify(event.details)).not.toContain("quokka");
    expect((await profile(hm, applicationId)).history[0]).toMatchObject({ kind: "step_submitted", to: "Questionnaire", actorUserId: hm.userId });
  });

  it("an attached file alone is enough, shows on the step, and a correction replaces it; the earlier one is kept", async () => {
    const { hm, applicationId } = await setup();
    const file = { name: "Sam questionnaire.pdf", bytes: PDF };
    expect((await recordStepForCandidate(hm, applicationId, QUESTIONNAIRE.id, typed("", { file }))).ok).toBe(true);
    let [step] = (await profile(hm, applicationId)).steps;
    expect(step.submissions[0]).toMatchObject({ answers: [], file: { fileName: "Sam questionnaire.pdf" } });
    expect((await listDocuments(hm, applicationId)).map((d) => d.questionnaire)).toEqual([true]);
    const first = step.submissions[0];

    const next = await recordStepForCandidate(hm, applicationId, QUESTIONNAIRE.id, typed("Typed now", { file: { name: "Right one.pdf", bytes: PDF } }), first.id);
    expect(next.ok).toBe(true);
    [step] = (await profile(hm, applicationId)).steps;
    expect(step.submissions.map((s) => [s.file?.fileName ?? null, s.corrected])).toEqual([["Right one.pdf", false], [null, true]]);
    expect((await listDocuments(hm, applicationId)).map((d) => d.fileName)).toEqual(["Right one.pdf"]);

    // A correction with no new file keeps the file; a stale id is refused.
    const live = step.submissions[0];
    expect(await recordStepForCandidate(hm, applicationId, QUESTIONNAIRE.id, typed("x"), first.id)).toMatchObject({ ok: false, error: { code: "step_changed" } });
    expect((await recordStepForCandidate(hm, applicationId, QUESTIONNAIRE.id, typed("Again"), live.id)).ok).toBe(true);
    expect((await profile(hm, applicationId)).steps[0].submissions[0].file?.fileName).toBe("Right one.pdf");
    // Adding over a completed step without naming what is corrected is refused.
    expect(await recordStepForCandidate(hm, applicationId, QUESTIONNAIRE.id, typed("x"))).toMatchObject({ ok: false, error: { code: "step_completed" } });

    // Replacing the file from the Documents card keeps it on the step.
    const [current] = await listDocuments(hm, applicationId);
    expect((await uploadDocument(hm, applicationId, { name: "Scan.pdf", bytes: PDF }, current.id)).ok).toBe(true);
    expect((await profile(hm, applicationId)).steps[0].submissions[0].file?.fileName).toBe("Scan.pdf");
  });

  it("refuses other file types, an empty record and a bad link; stores nothing", async () => {
    const { hm, applicationId } = await setup();
    expect(await recordStepForCandidate(hm, applicationId, QUESTIONNAIRE.id, typed("a", { file: { name: "photo.png", bytes: PNG } }))).toMatchObject({ ok: false, error: { message: QUESTIONNAIRE_FILE_TYPE } });
    expect(await recordStepForCandidate(hm, applicationId, QUESTIONNAIRE.id, typed(""))).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    expect(await recordStepForCandidate(hm, applicationId, VIDEO.id, videoPost("http://example.org/v"))).toMatchObject({ ok: false, error: { fields: { url: expect.any(String) } } });
    expect(await getDb().select().from(candidateStep)).toEqual([]);
    expect(await getDb().select().from(document)).toEqual([]);
    expect(store.keys()).toEqual([]);
  });

  it("a step they still had open shows as done, without what was typed for them; link holders never get the file", async () => {
    const { hm, role, applicationId } = await setup();
    await getDb().insert(candidateStep).values({ id: uuidv7(), applicationId, stepId: QUESTIONNAIRE.id, kind: "questionnaire", status: "sent", sentAt: new Date(), sentBy: null, completedAt: null });
    expect((await uploadDocument(hm, applicationId, { name: "Resume.pdf", bytes: PDF })).ok).toBe(true);
    expect((await recordStepForCandidate(hm, applicationId, QUESTIONNAIRE.id, typed("Typed", { file: { name: "q.pdf", bytes: PDF } }))).ok).toBe(true);
    expect((await applicantView(applicationId))[0]).toMatchObject({ state: "sent", answers: [] });

    const link = await createShareLink(hm, role.id, { label: "Committee", applicationIds: [applicationId] });
    if (!link.ok) throw new Error(JSON.stringify(link));
    const [row] = await getDb().select().from(shareLink);
    const docs = await listDocuments(hm, applicationId);
    const onLink = await getDb().transaction(async (tx) => ({
      page: await reviewCandidateTx(tx, (await linkStateTx(tx, row.id))!, applicationId),
      file: await reviewDocumentTx(tx, row.id, docs.find((d) => d.questionnaire)!.id),
    }));
    expect(onLink.page!.documents.map((d) => d.fileName)).toEqual(["Resume.pdf"]);
    expect(onLink.file).toBeNull();
    // It stays with this role's application when they are added to another one.
    expect((await getDb().transaction((tx) => filesOfTx(tx, applicationId))).map((f) => f.id)).toEqual([docs.find((d) => !d.questionnaire)!.id]);
  });

  it("never replaces what the candidate sent", async () => {
    const { hm, applicationId } = await setup();
    await getDb().insert(candidateStep).values({ id: uuidv7(), applicationId, stepId: VIDEO.id, kind: "intro_video", status: "sent", sentAt: new Date(), sentBy: null, completedAt: null });
    await getDb().transaction((tx) => submitStepTx(tx, applicationId, VIDEO.id, { kind: "intro_video", url: "https://youtu.be/theirs", note: "" }));
    expect(await recordStepForCandidate(hm, applicationId, VIDEO.id, videoPost("https://youtu.be/mine"))).toMatchObject({ ok: false, error: { code: "step_completed" } });
    const [sub] = await getDb().select().from(stepSubmission);
    expect(await recordStepForCandidate(hm, applicationId, VIDEO.id, videoPost("https://youtu.be/mine"), sub.id)).toMatchObject({ ok: false, error: { code: "step_completed" } });
    expect(await getDb().select().from(stepSubmission)).toHaveLength(1);
  });

  it("a step added to the role after the candidate was entered can be recorded, though the application keeps its setup version", async () => {
    const { hm, role, applicationId } = await setup([]);
    expect((await saveSteps(hm, role.id, { candidateSteps: [VIDEO], formQuestions: [] })).ok).toBe(true);
    const before = (await profile(hm, applicationId)).steps;
    expect(before.map((s) => [s.step.id, s.later, s.state])).toEqual([[VIDEO.id, true, "not_sent"]]);
    const [app] = await getDb().select().from(application).where(eq(application.id, applicationId));

    expect((await recordStepForCandidate(hm, applicationId, VIDEO.id, videoPost("https://youtu.be/abc"))).ok).toBe(true);
    const [after] = await getDb().select().from(application).where(eq(application.id, applicationId));
    expect(after.setupVersionId).toBe(app.setupVersionId);
    expect((await getRole(hm, role.id))!.stepCounts[applicationId]).toMatchObject({ completed: 1, total: 1 });
    // Never the candidate's to see.
    expect(await applicantView(applicationId)).toEqual([]);

    // It stays when the role drops the step later.
    expect((await saveSteps(hm, role.id, { candidateSteps: [], formQuestions: [] })).ok).toBe(true);
    const kept = (await profile(hm, applicationId)).steps;
    expect(kept.map((s) => [s.later, s.state, s.submissions[0].video?.url])).toEqual([[true, "completed", "https://youtu.be/abc"]]);
    expect((await profile(hm, applicationId)).history[0].to).toBeDefined();
    expect((await getDb().select().from(roleSetupVersion).where(eq(roleSetupVersion.roleId, role.id))).length).toBeGreaterThan(2);
  });

  it("interviewers, a limited role's outsiders and archived candidates are refused", async () => {
    const { admin, hm, interviewer, role, applicationId } = await setup();
    const post = videoPost("https://youtu.be/abc");
    expect(await recordStepForCandidate(interviewer, applicationId, VIDEO.id, post)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect((await saveRoleTeam(admin, role.id, { leadId: admin.userId, memberIds: [], limited: true })).ok).toBe(true);
    expect(await recordStepForCandidate(hm, applicationId, VIDEO.id, post)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect((await archiveCandidate(admin, applicationId)).ok).toBe(true);
    expect(await recordStepForCandidate(admin, applicationId, QUESTIONNAIRE.id, typed("a", { file: { name: "q.pdf", bytes: PDF } }))).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await getDb().select().from(stepSubmission)).toEqual([]);
    expect(store.keys()).toEqual([]);
  });

  it("the export holds it with who added it, and permanent delete removes it and the file", async () => {
    const { admin, hm, applicationId } = await setup();
    expect((await recordStepForCandidate(hm, applicationId, QUESTIONNAIRE.id, typed("Kept", { file: { name: "q.pdf", bytes: PDF } }))).ok).toBe(true);
    const [app] = await getDb().select().from(application).where(eq(application.id, applicationId));
    const record = await getDb().transaction((tx) => candidateRecordTx(tx, app.personId, { withOnboarding: true }));
    const text = JSON.stringify(record!.data);
    expect(text).toContain("Kept");
    expect(text).toContain('"addedByName":"Hana Manager"');
    expect(record!.files).toHaveLength(1);

    expect((await deleteCandidate(admin, applicationId, { confirmName: "Sam Rivera" })).ok).toBe(true);
    expect(await getDb().select().from(stepSubmission)).toEqual([]);
    expect(await getDb().select().from(document)).toEqual([]);
    expect(store.keys()).toEqual([]);
  });
});
