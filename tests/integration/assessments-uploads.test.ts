// Result files sent to a step, and storage that fails.

import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { describe, expect, it } from "vitest";
import { updateRolePublic } from "@/data/access/roles";
import { saveSteps } from "@/data/access/steps";
import { documentText } from "@/data/core/schema";
import { application, assessmentResult, candidateStep, stepSubmission } from "@/data/hiring/schema";
import { type CandidateStep } from "@/data/hiring/setup-definition";
import { getDb } from "@/data/platform/db";
import { memoryFileStore, setFileStoreForTests, type FileStore } from "@/data/platform/files";
import { openRole } from "./helpers";
import {
  PDF,
  SECRETS,
  pdfOf,
  pngOf,
  fileOf,
  multipart,
  apply,
  postAssessments,
  tasks,
  logs,
  store,
  runTasks,
  people,
  setup,
  sendAndOpen,
  rawStepPost,
  suiteHooks,
} from "./assessments-setup";

describe("story 4.4: intro video and assessments", () => {
  suiteHooks();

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
