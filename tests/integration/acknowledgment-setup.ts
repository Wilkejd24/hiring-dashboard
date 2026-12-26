// Shared setup for the acknowledgment tests.

import { APPLY_CONTACT, splitName } from "./apply-contact";
import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { afterEach, beforeEach, expect, vi, type MockInstance } from "vitest";
import type { AfterResponseTask } from "@/data/http/after-response";
import type { CandidateStep } from "@/data/hiring/setup-definition";

export const SAM_EMAIL = "sam.quillfeather@example.org";

export const { POST: applyRoute } = await import("@/app/(apply)/jobs/[roleId]/apply/send/route");

export const { acknowledgmentSubject, acknowledgmentText } = await import("@/data/access/acknowledgment");

export const { getApplicantPage } = await import("@/data/access/applicant");

export const { getApplication } = await import("@/data/access/candidates");

export const { confirmImport } = await import("@/data/access/import-confirm");

export const { previewImport } = await import("@/data/access/import");

export const { listMessages } = await import("@/data/access/messages");

export const { INTAKE_CONFIRMATION } = await import("@/data/access/public");

export const { updateRolePublic } = await import("@/data/access/roles");

export const { saveSteps } = await import("@/data/access/steps");

export const { submitQuestionnaire } = await import("@/data/access/step-submissions");

export const { message } = await import("@/data/comms/schema");

export const { HIRING_PROCESS } = await import("@/data/hiring/model");

export const { applicantLink, application, applicationHistory } = await import("@/data/hiring/schema");

export const { setAfterResponseForTests } = await import("@/data/http/after-response");

export const { setHumanCheckForTests } = await import("@/data/platform/captcha");

export const { getDb } = await import("@/data/platform/db");

export const { memoryFileStore, setFileStoreForTests } = await import("@/data/platform/files");

export const { actorFor, addCandidateOk, addUser, auditEvents, clearEmails, nonIdDetails, openRole, readEmails, resetDatabase } = await import("./helpers");

export const { TEST_BASE_URL } = await import("./test-env");

export const PDF = new TextEncoder().encode("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n");

export const SAM = { name: "Samantha Quillfeather", email: SAM_EMAIL };

export const LINK = /https?:\/\/\S+\/my\/open\/([A-Za-z0-9_-]{43})/;

export const IP = "203.0.113.7";

export const ENUMS = new Set<string>(["public", "system", "applicant", "acknowledgment", "sending", "sent", "failed", "unreachable", "applied", "added", "imported", "replaced", "<5m", "unknown", "repeat_application", "applicant_link", "Error", "misconfigured"]);

export async function apply(roleId: string, ip = IP) {
  const form = new FormData();
  for (const [k, v] of Object.entries({ ...APPLY_CONTACT, ...splitName(SAM.name), email: SAM.email })) form.set(k, v);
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

export async function open(token: string) {
  const { GET } = await import("@/app/(apply)/my/open/[token]/route");
  const response = await GET(new Request(`${TEST_BASE_URL}/my/open/${token}`, { headers: { "cf-connecting-ip": IP } }), { params: Promise.resolve({ token }) });
  return response.headers.get("location");
}

export const questionnaire = (): CandidateStep => ({
  id: uuidv7(),
  kind: "questionnaire",
  title: "About you",
  instructions: "",
  openOnApply: true,
  questions: [{ id: uuidv7(), label: "Where do you worship now?", help: "", required: true, long: false }],
});

export const video = (): CandidateStep => ({ id: uuidv7(), kind: "intro_video", title: "Intro video", instructions: "", openOnApply: false });

export let tasks: AfterResponseTask[];

export let logs: MockInstance[];

export const tokens: string[] = [];

export async function runTasks() {
  const pending = tasks.splice(0);
  for (const t of pending) await t();
}

export async function tokensTo(to = SAM.email): Promise<string[]> {
  const found = (await readEmails()).filter((e) => e.to === to).map((e) => e.text.match(LINK)?.[1]).filter((t): t is string => Boolean(t));
  for (const t of found) if (!tokens.includes(t)) tokens.push(t);
  return found;
}

/** An Open, listed role with a questionnaire open on apply and a video step. */
export async function setup() {
  const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
  const role = await openRole(hm, "Youth Pastor");
  expect((await updateRolePublic(hm, role.id, { publicDescription: "Lead our youth.", takesApplications: true })).ok).toBe(true);
  const steps = [questionnaire(), video()];
  expect((await saveSteps(hm, role.id, { candidateSteps: steps, formQuestions: [] })).ok).toBe(true);
  return { hm, role, steps };
}

export async function applied(roleId: string) {
  expect(await apply(roleId)).toEqual({ status: 200, body: { ok: true, message: INTAKE_CONFIRMATION } });
  const [app] = await getDb().select().from(application).where(eq(application.roleId, roleId));
  return app;
}

/** The mocks' state belongs to each test file, which hands it in. */
export function suiteHooks({ email, queue }: { email: { override: null | (() => Promise<{ id: string | null }>) }; queue: { fail: boolean } }) {
  beforeEach(async () => {
    await resetDatabase();
    await clearEmails();
    setFileStoreForTests(memoryFileStore());
    setHumanCheckForTests(async () => "skipped");
    tasks = [];
    setAfterResponseForTests((task) => tasks.push(task));
    logs = (["error", "warn", "log", "info"] as const).map((m) => vi.spyOn(console, m));
    tokens.length = 0;
    email.override = null;
    queue.fail = false;
  });

  afterEach(async () => {
    // E04-REQ-40: no token in logs, audit rows or stored messages; no email or name in logs or audit rows.
    const printed = JSON.stringify(logs.flatMap((l) => l.mock.calls));
    const audit = JSON.stringify(await auditEvents());
    const stored = JSON.stringify(await getDb().select().from(message));
    for (const t of tokens) {
      expect(printed).not.toContain(t);
      expect(audit).not.toContain(t);
      expect(stored).not.toContain(t);
    }
    for (const secret of [SAM.email, SAM.name, IP]) {
      expect(printed).not.toContain(secret);
      expect(audit).not.toContain(secret);
    }
    // INV-9, AD-15: Epic 4's and Comms' events keep ids, enums and counts only.
    for (const e of (await auditEvents()).filter((ev) => /^(applicant_link\.|message\.|application\.)/.test(ev.action))) {
      expect(nonIdDetails(e.details, ENUMS), e.action).toEqual([]);
    }
    for (const l of logs) l.mockRestore();
    vi.unstubAllEnvs();
    email.override = null;
    setFileStoreForTests(null);
    setHumanCheckForTests(null);
    setAfterResponseForTests(null);
  });
}
