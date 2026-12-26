// Shared setup for the role step tests.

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
import { application } from "@/data/hiring/schema";
import { stepKinds, type CandidateStep, type FormQuestion } from "@/data/hiring/setup-definition";
import { stepRefusals } from "@/data/hiring/step-submit";
import { setAfterResponseForTests, type AfterResponseTask } from "@/data/http/after-response";
import { setHumanCheckForTests } from "@/data/platform/captcha";
import { getDb } from "@/data/platform/db";
import { memoryFileStore, setFileStoreForTests } from "@/data/platform/files";
import { actorFor, addUser, auditEvents, clearEmails, nonIdDetails, openRole, readEmails, resetDatabase } from "./helpers";
import { TEST_BASE_URL } from "./test-env";

export const PDF = new TextEncoder().encode("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n");

export const SAM = { name: "Samantha Quillfeather", email: "sam.quillfeather@example.org" };

export const LINK = /https?:\/\/\S+\/my\/open\/([A-Za-z0-9_-]{43})/;

// Question text and answers that must never reach logs or audit rows (E04-REQ-40).
export const Q_TEXT = { short: "Where do you worship now zebrafinch?", longOpt: "Tell us about your faith walk marmoset", longReq: "Describe a ministry you led okapi" };

export const ANSWERS = { short: "Hope Chapel quokka", longOpt: "", longReq: "Line one narwhal\nLine two axolotl" };

export const FORM_TEXT = { req: "Which campus suits you pangolin?", opt: "How did you hear of us capybara?" };

export const ENUMS = new Set<string>([
  ...stepKinds,
  ...stepRefusals,
  "public",
  "system",
  "applicant",
  "step_sent",
  "acknowledgment",
  "sending",
  "sent",
  "completed",
  "candidate_step.manage",
  "role.manage",
  "<5m",
  "unknown",
  "draft",
  "open",
  "publicDescription",
  "takesApplications",
  "invalid_input",
  "applied",
  "added",
  "applicant_link",
  "reason",
]);

export function questionnaire(overrides: Partial<Extract<CandidateStep, { kind: "questionnaire" }>> = {}): Extract<CandidateStep, { kind: "questionnaire" }> {
  return {
    id: uuidv7(),
    kind: "questionnaire",
    title: "Ministry questionnaire",
    instructions: "Take your time.",
    openOnApply: false,
    questions: [
      { id: uuidv7(), label: Q_TEXT.short, help: "", required: true, long: false },
      { id: uuidv7(), label: Q_TEXT.longOpt, help: "Optional", required: false, long: true },
      { id: uuidv7(), label: Q_TEXT.longReq, help: "", required: true, long: true },
    ],
    ...overrides,
  };
}

export const video = (): CandidateStep => ({ id: uuidv7(), kind: "intro_video", title: "Intro video", instructions: "", openOnApply: false });

export const assessments = (): CandidateStep => ({ id: uuidv7(), kind: "assessments", title: "Assessments", instructions: "", openOnApply: false });

export function formQuestions(): FormQuestion[] {
  return [
    { id: uuidv7(), label: FORM_TEXT.req, help: "", required: true },
    { id: uuidv7(), label: FORM_TEXT.opt, help: "", required: false },
  ];
}

export async function apply(roleId: string, extra: Record<string, string> = {}, who = SAM, ip = "203.0.113.7") {
  const form = new FormData();
  for (const [k, v] of Object.entries({ ...APPLY_CONTACT, ...splitName(who.name), email: who.email, ...extra })) form.set(k, v);
  form.set("resume", new File([PDF as Uint8Array<ArrayBuffer>], "resume.pdf"));
  const encoded = new Request("http://x/", { method: "POST", body: form });
  const body = new Uint8Array(await encoded.arrayBuffer());
  const response = await applyRoute(
    new Request(`${TEST_BASE_URL}/jobs/${roleId}/apply/send`, {
      method: "POST",
      headers: {
        host: "localhost:3000",
        origin: TEST_BASE_URL,
        "content-type": encoded.headers.get("content-type")!,
        "content-length": String(body.byteLength),
        "cf-connecting-ip": ip,
      },
      body,
    }),
    { params: Promise.resolve({ roleId }) },
  );
  return { status: response.status, body: await response.json() };
}

export async function postStep(stepId: string, body: unknown, headers: Record<string, string> = {}) {
  const text = JSON.stringify(body);
  const response = await stepRoute(
    new Request(`${TEST_BASE_URL}/my/steps/${stepId}`, {
      method: "POST",
      headers: { host: "localhost:3000", origin: TEST_BASE_URL, "content-type": "application/json", "content-length": String(new TextEncoder().encode(text).byteLength), ...headers },
      body: text,
    }),
    { params: Promise.resolve({ stepId }) },
  );
  return { status: response.status, body: await response.json(), cacheControl: response.headers.get("cache-control") };
}

export const answerKey = (q: { id: string }) => `q_${q.id}`;

export let tasks: AfterResponseTask[];

export let logs: MockInstance[];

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

/** An Open, listed role with the given steps and form questions, and Sam's application. */
export async function setup(opts: { steps?: CandidateStep[]; form?: FormQuestion[]; answers?: Record<string, string> } = {}) {
  const { hm, interviewer } = await people();
  const role = await openRole(hm, "Youth Pastor");
  expect((await updateRolePublic(hm, role.id, { publicDescription: "Lead our youth.", takesApplications: true })).ok).toBe(true);
  const steps = opts.steps ?? [questionnaire(), video(), assessments()];
  const form = opts.form ?? [];
  const saved = await saveSteps(hm, role.id, { candidateSteps: steps, formQuestions: form });
  expect(saved.ok).toBe(true);
  expect(await apply(role.id, opts.answers ?? {})).toEqual({ status: 200, body: { ok: true, message: INTAKE_CONFIRMATION } });
  const [app] = await getDb().select().from(application).where(eq(application.roleId, role.id));
  return { hm, interviewer, role, steps, form, applicationId: app.id };
}

export async function sendAndOpen(hm: Parameters<typeof sendStep>[0], applicationId: string, stepId: string) {
  const sent = await sendStep(hm, applicationId, stepId);
  expect(sent.ok).toBe(true);
  await runTasks();
  return lastToken();
}

export function suiteHooks() {
  beforeEach(async () => {
    await resetDatabase();
    await clearEmails();
    setFileStoreForTests(memoryFileStore());
    setHumanCheckForTests(async () => "skipped");
    tasks = [];
    setAfterResponseForTests((task) => tasks.push(task));
    logs = (["error", "warn", "log", "info"] as const).map((m) => vi.spyOn(console, m));
    tokens.length = 0;
  });

  afterEach(async () => {
    // E04-REQ-40: no answers, question text, token or email in logs or audit rows; no token in stored messages.
    const printed = JSON.stringify(logs.flatMap((l) => l.mock.calls));
    const audit = JSON.stringify(await auditEvents());
    const messages = JSON.stringify(await getDb().select().from(message));
    for (const secret of [...Object.values(Q_TEXT), ...Object.values(ANSWERS).filter(Boolean), ...Object.values(FORM_TEXT), "Line one narwhal", "Hope Chapel", SAM.email, SAM.name]) {
      expect(printed).not.toContain(secret);
      expect(audit).not.toContain(secret);
    }
    for (const t of tokens) {
      expect(printed).not.toContain(t);
      expect(audit).not.toContain(t);
      expect(messages).not.toContain(t);
    }
    // AD-15: ids, enum values and counts only (a form answer's field name is `q_<question id>`).
    const ours = /^(candidate_step\.|role\.steps_changed$|application\.(applied|viewed)$|intake\.refused$|applicant_link\.issued$|applicant_page\.viewed$)/;
    for (const event of (await auditEvents()).filter((e) => ours.test(e.action))) {
      const details = JSON.parse(JSON.stringify(event.details).replace(/"q_([0-9a-f-]{36})"/g, '"$1"')) as Record<string, unknown>;
      expect(nonIdDetails(details, ENUMS), event.action).toEqual([]);
    }
    for (const l of logs) l.mockRestore();
    setFileStoreForTests(null);
    setHumanCheckForTests(null);
    setAfterResponseForTests(null);
  });
}
