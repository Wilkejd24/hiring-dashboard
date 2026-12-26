// Shared setup for the intro video and assessments tests.

import { APPLY_CONTACT, splitName } from "./apply-contact";
import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { afterEach, beforeEach, expect, vi, type MockInstance } from "vitest";
import { POST as applyRoute } from "@/app/(apply)/jobs/[roleId]/apply/send/route";
import { POST as stepRoute } from "@/app/(apply)/my/steps/[stepId]/route";
import { INTAKE_CONFIRMATION } from "@/data/access/public";
import { updateRolePublic } from "@/data/access/roles";
import { saveSteps, sendStep } from "@/data/access/steps";
import { message } from "@/data/comms/schema";
import { assessmentKeys, assessmentSources } from "@/data/hiring/assessments";
import { application } from "@/data/hiring/schema";
import { stepKinds, type CandidateStep } from "@/data/hiring/setup-definition";
import { stepRefusals } from "@/data/hiring/step-submit";
import { setAfterResponseForTests, type AfterResponseTask } from "@/data/http/after-response";
import { setHumanCheckForTests } from "@/data/platform/captcha";
import { getDb } from "@/data/platform/db";
import { memoryFileStore, setFileStoreForTests } from "@/data/platform/files";
import { actorFor, addUser, auditEvents, clearEmails, nonIdDetails, openRole, readEmails, resetDatabase } from "./helpers";
import { TEST_BASE_URL } from "./test-env";

/** Story 4.4: intro video and assessments (E04-REQ-25, 33..40, INV-8, INV-9). */

export const PDF = new TextEncoder().encode("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n");

export const SAM = { name: "Samantha Quillfeather", email: "sam.quillfeather@example.org" };

export const LINK = /https?:\/\/\S+\/my\/open\/([A-Za-z0-9_-]{43})/;

export const LOOM = "https://www.loom.com/share/x";

// Results, notes, links and file names that must never reach logs or audit rows (E04-REQ-40).
export const SECRETS = {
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

export const ENUMS = new Set<string>([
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

export const step = (kind: "intro_video" | "assessments", openOnApply = false): CandidateStep => ({
  id: uuidv7(),
  kind,
  title: kind === "intro_video" ? "Intro video" : "Assessments",
  instructions: "",
  openOnApply,
});

export function pdfOf(size: number): Uint8Array {
  const bytes = new Uint8Array(size).fill(0x20);
  bytes.set(PDF);
  return bytes;
}

export function pngOf(size: number): Uint8Array {
  const bytes = new Uint8Array(size);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return bytes;
}

export const DOCX = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0]);

export const fileOf = (bytes: Uint8Array, name: string) => new File([bytes as Uint8Array<ArrayBuffer>], name);

export async function multipart(form: FormData) {
  const encoded = new Request("http://x/", { method: "POST", body: form });
  return { type: encoded.headers.get("content-type")!, body: new Uint8Array(await encoded.arrayBuffer()) };
}

export async function apply(roleId: string, extra: Record<string, string> = {}, files: Record<string, File> = {}, who = SAM) {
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

export async function postJson(stepId: string, payload: unknown, token: string) {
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

export async function postAssessments(stepId: string, fields: Record<string, string>, files: Record<string, File>, token: string) {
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

export let tasks: AfterResponseTask[];

export let logs: MockInstance[];

export let store: ReturnType<typeof memoryFileStore>;

export const tokens: string[] = [];

export async function runTasks() {
  const pending = tasks.splice(0);
  for (const t of pending) await t();
}

export async function lastToken(to = SAM.email): Promise<string> {
  const found = (await readEmails()).filter((e) => e.to === to).map((e) => e.text.match(LINK)?.[1]).filter((t): t is string => Boolean(t));
  for (const t of found) if (!tokens.includes(t)) tokens.push(t);
  const token = found.at(-1);
  if (!token) throw new Error("no link emailed");
  return token;
}

export async function people() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const interviewer = actorFor(await addUser({ email: "iv@example.org", name: "Ivo Interviewer", appRole: "interviewer" }));
  return { hm, interviewer };
}

/** An Open, listed role with an intro video and an assessments step. */
export async function listedRole(title = "Youth Pastor") {
  const { hm, interviewer } = await people();
  const role = await openRole(hm, title);
  expect((await updateRolePublic(hm, role.id, { publicDescription: "Lead our youth.", takesApplications: true })).ok).toBe(true);
  const steps = [step("intro_video"), step("assessments")];
  expect((await saveSteps(hm, role.id, { candidateSteps: steps, formQuestions: [] })).ok).toBe(true);
  return { hm, interviewer, role, steps };
}

export async function setup(extra: Record<string, string> = {}, files: Record<string, File> = {}) {
  const ctx = await listedRole();
  expect(await apply(ctx.role.id, extra, files)).toEqual({ status: 200, body: { ok: true, message: INTAKE_CONFIRMATION } });
  const [app] = await getDb().select().from(application).where(eq(application.roleId, ctx.role.id));
  return { ...ctx, applicationId: app.id };
}

export async function sendAndOpen(hm: Parameters<typeof sendStep>[0], applicationId: string, stepId: string) {
  expect((await sendStep(hm, applicationId, stepId)).ok).toBe(true);
  await runTasks();
  return lastToken();
}

export async function rawStepPost(stepId: string, body: Uint8Array, type: string, token: string, length = String(body.byteLength)) {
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

export function suiteHooks() {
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
}
