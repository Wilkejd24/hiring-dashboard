import { APPLY_CONTACT, splitName } from "./apply-contact";
import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";

const email = vi.hoisted(() => ({
  /** null: the real (capture) transport. Otherwise runs instead of sending. */
  override: null as null | (() => Promise<{ id: string | null }>),
}));

vi.mock("@/src/platform/email", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/src/platform/email")>();
  return {
    ...real,
    sendEmail: vi.fn(async (message: Parameters<typeof real.sendEmail>[0]) => (email.override ? email.override() : real.sendEmail(message))),
  };
});

const queue = vi.hoisted(() => ({ fail: false }));

vi.mock("@/src/comms/messages", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/src/comms/messages")>();
  return {
    ...real,
    queueSystemMessageTx: vi.fn(async (...args: Parameters<typeof real.queueSystemMessageTx>) => {
      if (queue.fail) throw new Error(`queue broke for ${SAM_EMAIL}`);
      return real.queueSystemMessageTx(...args);
    }),
  };
});

const SAM_EMAIL = "sam.quillfeather@example.org";

const { POST: applyRoute } = await import("@/app/(apply)/jobs/[roleId]/apply/send/route");
const { acknowledgmentSubject, acknowledgmentText, ACKNOWLEDGMENT_DONE, ACKNOWLEDGMENT_LATER, ACKNOWLEDGMENT_READY } = await import("@/src/access/acknowledgment");
const { getApplicantPage } = await import("@/src/access/applicant");
const { getApplication } = await import("@/src/access/candidates");
const { confirmImport, previewImport } = await import("@/src/access/import");
const { listMessages } = await import("@/src/access/messages");
const { INTAKE_CONFIRMATION } = await import("@/src/access/public");
const { updateRolePublic } = await import("@/src/access/roles");
const { saveSteps, submitQuestionnaire } = await import("@/src/access/steps");
const { message } = await import("@/src/comms/schema");
const { HIRING_PROCESS, HIRING_PROCESS_AFTER_APPLYING } = await import("@/src/hiring/model");
const { applicantLink, application, applicationHistory } = await import("@/src/hiring/schema");
const { setAfterResponseForTests } = await import("@/src/http/after-response");
const { setHumanCheckForTests } = await import("@/src/platform/captcha");
const { getDb } = await import("@/src/platform/db");
const { memoryFileStore, setFileStoreForTests } = await import("@/src/platform/files");
const { actorFor, addCandidateOk, addUser, auditEvents, clearEmails, nonIdDetails, openRole, readEmails, resetDatabase } = await import("./helpers");
const { TEST_BASE_URL } = await import("./test-env");

import type { AfterResponseTask } from "@/src/http/after-response";
import type { CandidateStep } from "@/src/hiring/setup-definition";

const PDF = new TextEncoder().encode("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n");
const SAM = { name: "Samantha Quillfeather", email: SAM_EMAIL };
const LINK = /https?:\/\/\S+\/my\/open\/([A-Za-z0-9_-]{43})/;
const IP = "203.0.113.7";

const ENUMS = new Set<string>(["public", "system", "applicant", "acknowledgment", "sending", "sent", "failed", "unreachable", "applied", "added", "imported", "replaced", "<5m", "unknown", "repeat_application", "applicant_link", "Error", "misconfigured"]);

async function apply(roleId: string, ip = IP) {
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

async function open(token: string) {
  const { GET } = await import("@/app/(apply)/my/open/[token]/route");
  const response = await GET(new Request(`${TEST_BASE_URL}/my/open/${token}`, { headers: { "cf-connecting-ip": IP } }), { params: Promise.resolve({ token }) });
  return response.headers.get("location");
}

const questionnaire = (): CandidateStep => ({
  id: uuidv7(),
  kind: "questionnaire",
  title: "About you",
  instructions: "",
  openOnApply: true,
  questions: [{ id: uuidv7(), label: "Where do you worship now?", help: "", required: true, long: false }],
});
const video = (): CandidateStep => ({ id: uuidv7(), kind: "intro_video", title: "Intro video", instructions: "", openOnApply: false });

describe("story 4.5: acknowledgment", () => {
  let tasks: AfterResponseTask[];
  let logs: MockInstance[];
  const tokens: string[] = [];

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

  async function runTasks() {
    const pending = tasks.splice(0);
    for (const t of pending) await t();
  }

  async function tokensTo(to = SAM.email): Promise<string[]> {
    const found = (await readEmails()).filter((e) => e.to === to).map((e) => e.text.match(LINK)?.[1]).filter((t): t is string => Boolean(t));
    for (const t of found) if (!tokens.includes(t)) tokens.push(t);
    return found;
  }

  /** An Open, listed role with a questionnaire open on apply and a video step. */
  async function setup() {
    const hm = actorFor(await addUser({ email: "hm@example.org", name: "Hana Manager", appRole: "hiring_manager" }));
    const role = await openRole(hm, "Youth Pastor");
    expect((await updateRolePublic(hm, role.id, { publicDescription: "Lead our youth.", takesApplications: true })).ok).toBe(true);
    const steps = [questionnaire(), video()];
    expect((await saveSteps(hm, role.id, { candidateSteps: steps, formQuestions: [] })).ok).toBe(true);
    return { hm, role, steps };
  }

  async function applied(roleId: string) {
    expect(await apply(roleId)).toEqual({ status: 200, body: { ok: true, message: INTAKE_CONFIRMATION } });
    const [app] = await getDb().select().from(application).where(eq(application.roleId, roleId));
    return app;
  }

  it("acknowledgmentText: role, the process after applying, each step marked, the link and the reply line", () => {
    const steps = [
      { id: "a", kind: "questionnaire" as const, title: "About you" },
      { id: "b", kind: "intro_video" as const, title: "Intro video" },
      { id: "c", kind: "assessments" as const, title: "Assessments" },
    ];
    const text = acknowledgmentText({ roleTitle: "Youth Pastor", steps, openStepIds: ["a"], doneStepIds: ["c"], link: "https://x.example/my/open/T", replies: true });
    // "What happens next" is the process after applying, chosen by key, not by position.
    expect(HIRING_PROCESS_AFTER_APPLYING.map((p) => p.key)).toEqual(HIRING_PROCESS.filter((p) => p.key !== "apply").map((p) => p.key));
    expect(HIRING_PROCESS_AFTER_APPLYING.some((p) => p.key === "apply")).toBe(false);
    expect(text).toBe(
      [
        "Thank you for applying for Youth Pastor at Christ Community Church.",
        "",
        "What happens next:",
        ...HIRING_PROCESS_AFTER_APPLYING.map((p, i) => `${i + 1}. ${p.title}: ${p.detail}`),
        "",
        "Your steps for this role:",
        "- About you (questionnaire) — ready now",
        "- Intro video — we'll email you when it's time",
        "- Assessments — received",
        "",
        "Your application page (personal; please don't forward it):",
        "https://x.example/my/open/T",
        "",
        "Questions? Reply to this email.",
      ].join("\n"),
    );
    // A role with no steps has no steps section.
    expect(acknowledgmentText({ roleTitle: "Organist", steps: [], openStepIds: [], link: "L", replies: true })).not.toContain("Your steps");
    // Without EMAIL_REPLY_TO replies reach nobody: no reply line, the link ends the body.
    const noReplies = acknowledgmentText({ roleTitle: "Organist", steps: [], openStepIds: [], link: "L", replies: false });
    expect(noReplies).not.toContain("Reply");
    expect(noReplies.endsWith("\nL")).toBe(true);
  });

  it("acknowledgmentSubject: one line, whitespace collapsed, at most 200 characters", () => {
    expect(acknowledgmentSubject("Youth Pastor")).toBe("We received your application for Youth Pastor");
    expect(acknowledgmentSubject("Youth\r\nPastor \t (part  time)\n")).toBe("We received your application for Youth Pastor (part time)");
    const long = acknowledgmentSubject("Ж".repeat(300));
    expect([...long]).toHaveLength(200);
    expect(long.endsWith("…")).toBe(true);
    expect(long).not.toMatch(/[\r\n]/);
  });

  it("E04-REQ-15, OKR-1: a new application gets one acknowledgment, sent in the after-response step; it names the role, process and steps, with a working link stored as [personal link]", async () => {
    vi.stubEnv("EMAIL_REPLY_TO", "hiring@example.org");
    const { role } = await setup();
    const app = await applied(role.id);
    // Queued in the intake transaction: Sending before the response's after-step runs.
    const queued = await getDb().select().from(message).where(eq(message.applicationId, app.id));
    expect(queued).toEqual([expect.objectContaining({ kind: "acknowledgment", status: "sending", redacted: true, sentBy: null })]);
    expect(await readEmails()).toEqual([]);

    await runTasks();
    const [stored] = await getDb().select().from(message).where(eq(message.applicationId, app.id));
    expect(stored).toMatchObject({ kind: "acknowledgment", status: "sent", subject: "We received your application for Youth Pastor" });
    // OKR-1: within a minute of the application.
    expect(stored.sentAt!.getTime() - app.createdAt.getTime()).toBeLessThan(60_000);

    const emails = await readEmails();
    expect(emails).toHaveLength(1);
    expect(emails[0]).toMatchObject({ to: SAM.email, subject: "We received your application for Youth Pastor" });
    const text = emails[0].text;
    expect(text).toContain("Thank you for applying for Youth Pastor");
    for (const p of HIRING_PROCESS_AFTER_APPLYING) expect(text).toContain(p.detail);
    expect(text).toContain(`- About you (questionnaire) — ${ACKNOWLEDGMENT_READY}`);
    expect(text).toContain(`- Intro video — ${ACKNOWLEDGMENT_LATER}`);
    expect(text).toContain("Questions? Reply to this email.");
    const [token] = await tokensTo();
    expect(text).toContain(`${TEST_BASE_URL}/my/open/${token}`);
    expect(stored.body).toContain("/my/open/[personal link]");
    expect(stored.body).not.toContain(token);

    // The link works and opens this application only (INV-8), with the open step To do.
    expect(await open(token)).toBe("/my");
    const page = await getApplicantPage(token, { ip: null });
    expect(page.state === "ok" && [page.view.applicationId, page.view.steps.map((s) => s.state)]).toEqual([app.id, ["to_do", "waiting"]]);

    const events = await auditEvents();
    expect(events.filter((e) => e.action === "applicant_link.issued").map((e) => e.details)).toEqual([
      expect.objectContaining({ applicationId: app.id, reason: "acknowledgment", messageId: stored.id, actor: "public" }),
    ]);
    expect(events.filter((e) => e.action === "message.delivered")).toHaveLength(1);
  });

  it("E04-REQ-15: no interim step email at apply", async () => {
    const { role } = await setup();
    await applied(role.id);
    await runTasks();
    expect((await getDb().select().from(message)).map((m) => m.kind)).toEqual(["acknowledgment"]);
    const emails = await readEmails();
    expect(emails.map((e) => e.subject)).toEqual(["We received your application for Youth Pastor"]);
    // EMAIL_REPLY_TO is unset here: no reply line.
    expect(emails[0].text).not.toContain("Reply to this email");
    await tokensTo();
  });

  it("E04-REQ-15: a repeat gets one more acknowledgment with a fresh link from its own version (a sent-back step 'received'); the old link works until the new one is opened; no applicant_link message", async () => {
    const { hm, role, steps } = await setup();
    const app = await applied(role.id);
    await runTasks();
    const [first] = await tokensTo();
    // The applicant sends back the open questionnaire; then the role's steps change (a new setup version).
    const q = steps[0] as Extract<CandidateStep, { kind: "questionnaire" }>;
    expect((await submitQuestionnaire(first, q.id, { [`q_${q.questions[0].id}`]: "Hope Chapel" }, { ip: null })).status).toBe(200);
    const later: CandidateStep = { id: uuidv7(), kind: "assessments", title: "Added later", instructions: "", openOnApply: false };
    expect((await saveSteps(hm, role.id, { candidateSteps: [...steps, later], formQuestions: [] })).ok).toBe(true);
    await clearEmails();
    expect(await apply(role.id)).toEqual({ status: 200, body: { ok: true, message: INTAKE_CONFIRMATION } });
    await runTasks();
    const [second] = await tokensTo();
    expect(second).not.toBe(first);
    const [again] = await readEmails();
    expect(again.text).toContain(`- About you (questionnaire) — ${ACKNOWLEDGMENT_DONE}`);
    expect(again.text).toContain(`- Intro video — ${ACKNOWLEDGMENT_LATER}`);
    expect(again.text).not.toContain("Added later");
    const stored = await getDb().select().from(message).where(eq(message.applicationId, app.id));
    expect(stored.map((m) => [m.kind, m.status])).toEqual([
      ["acknowledgment", "sent"],
      ["acknowledgment", "sent"],
    ]);
    expect(await getDb().select().from(message).where(eq(message.kind, "applicant_link"))).toEqual([]);
    // 4.2 rule: both work until the new one is opened.
    expect((await getApplicantPage(first, { ip: null })).state).toBe("ok");
    expect(await open(second)).toBe("/my");
    expect(await open(first)).toBe("/my/expired");
    expect(await getDb().select().from(application)).toHaveLength(1);
  });

  it("E04-REQ-15: a repeat on an application declined 31 days ago sends nothing", async () => {
    const { role } = await setup();
    const app = await applied(role.id);
    await runTasks();
    await tokensTo();
    await getDb()
      .update(application)
      .set({ outcome: "declined", outcomeReason: "Not this time", decidedAt: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000) })
      .where(eq(application.id, app.id));
    await clearEmails();
    expect(await apply(role.id)).toEqual({ status: 200, body: { ok: true, message: INTAKE_CONFIRMATION } });
    await runTasks();
    expect(await readEmails()).toEqual([]);
    expect(await getDb().select().from(message)).toHaveLength(1);
  });

  it("E04-REQ-10: a repeat on an application declined 10 days ago gets 4.2's plain link email, not the acknowledgment", async () => {
    const { role } = await setup();
    const app = await applied(role.id);
    await runTasks();
    await tokensTo();
    await getDb()
      .update(application)
      .set({ outcome: "declined", outcomeReason: "Not this time", decidedAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000) })
      .where(eq(application.id, app.id));
    await clearEmails();
    expect(await apply(role.id)).toEqual({ status: 200, body: { ok: true, message: INTAKE_CONFIRMATION } });
    await runTasks();
    const stored = await getDb().select().from(message).where(eq(message.applicationId, app.id));
    expect(stored.map((m) => m.kind)).toEqual(["acknowledgment", "applicant_link"]);
    expect(stored[1]).toMatchObject({ status: "sent", redacted: true, subject: "Your application link" });
    expect(stored[1].body).not.toContain("What happens next");
    const [mail] = await readEmails();
    expect(mail.text).not.toContain("What happens next");
    const [token] = await tokensTo();
    expect(await open(token)).toBe("/my");
    expect((await auditEvents()).filter((e) => e.action === "applicant_link.issued").map((e) => e.details.reason)).toEqual(["acknowledgment", "repeat_application"]);
  });

  it("E04-REQ-16: a queue failure keeps the application, answers the same, and is recorded for staff (audit and history); logs the error kind only", async () => {
    const { role } = await setup();
    queue.fail = true;
    const app = await applied(role.id);
    await runTasks();
    expect(app).toBeTruthy();
    expect((await auditEvents()).filter((e) => e.action === "application.applied")).toHaveLength(1);
    expect(await getDb().select().from(message)).toEqual([]);
    expect(await getDb().select().from(applicantLink)).toEqual([]);
    const failed = (await auditEvents()).filter((e) => e.action === "acknowledgment.queue_failed");
    expect(failed).toEqual([expect.objectContaining({ actorUserId: null, recordId: app.id, details: { applicationId: app.id, error: "Error", actor: "system" } })]);
    const history = await getDb().select().from(applicationHistory).where(eq(applicationHistory.applicationId, app.id));
    expect(history.filter((h) => h.kind === "message_failed")).toEqual([expect.objectContaining({ actorUserId: null, toValue: "acknowledgment" })]);
    expect(logs[0]).toHaveBeenCalledWith("acknowledgment.queue_failed", { error: "Error" });
    expect(JSON.stringify(logs.flatMap((l) => l.mock.calls))).not.toContain("queue broke");
  });

  it("E04-REQ-15: candidates added by hand or imported get no acknowledgment", async () => {
    const { hm, role } = await setup();
    await addCandidateOk(hm, role.id, { name: "Bea Hand", email: "bea@example.org" });
    const csv = { text: "name,email address,phone,source,stage,outcome,decision date,screening sort\nCy Import,cy@example.org,,,,,,\n", name: "export.csv" };
    const preview = await previewImport(hm, role.id, { csv, choices: "{}", entries: "[]" });
    expect(preview.ok).toBe(true);
    const done = await confirmImport(hm, role.id, { csv, choices: "{}", assignments: "{}", zip: null });
    expect(done).toMatchObject({ ok: true, data: { imported: 1 } });
    await runTasks();
    expect(await getDb().select().from(application)).toHaveLength(2);
    expect(await getDb().select().from(message)).toEqual([]);
    expect(await getDb().select().from(applicantLink)).toEqual([]);
    expect(await readEmails()).toEqual([]);
  });

  it("E04-REQ-16: a failed send is Failed on the profile's Messages card and history; the application stands; logged with the error's kind only", async () => {
    const { hm, role } = await setup();
    email.override = async () => {
      throw new Error(`fetch failed for ${SAM.email}`);
    };
    const app = await applied(role.id);
    await runTasks();
    const [stored] = await getDb().select().from(message).where(eq(message.applicationId, app.id));
    expect(stored).toMatchObject({ kind: "acknowledgment", status: "failed", failure: "unreachable", sentAt: null });
    const [item] = await listMessages(hm, app.id);
    expect(item).toMatchObject({ kind: "acknowledgment", status: "failed", redacted: true, retryable: false });
    const profile = await getApplication(hm, app.id, role.id);
    expect(profile?.origin).toBe("applied");
    expect(profile?.history.map((h) => h.kind)).toContain("message_failed");
    expect(logs[0]).toHaveBeenCalledWith("message.send_failed", { messageId: stored.id, error: "Error" });
    expect(JSON.stringify(logs.flatMap((l) => l.mock.calls))).not.toContain("fetch failed");
  });

  it("E04-REQ-16: without BETTER_AUTH_URL the application is saved, answered the same, nothing is sent, and the failure is recorded for staff (error misconfigured)", async () => {
    const { hm, role } = await setup();
    vi.stubEnv("BETTER_AUTH_URL", "");
    const app = await applied(role.id);
    await runTasks();
    expect(app).toBeTruthy();
    expect(await getDb().select().from(message)).toEqual([]);
    expect(await getDb().select().from(applicantLink)).toEqual([]);
    expect(logs[0]).toHaveBeenCalledWith("applicant_link.misconfigured", { missing: "BETTER_AUTH_URL" });
    // Recorded like any other queue failure: audit (system actor, error kind only) and history, so the profile shows it.
    const failed = (await auditEvents()).filter((e) => e.action === "acknowledgment.queue_failed");
    expect(failed).toEqual([expect.objectContaining({ actorUserId: null, recordId: app.id, details: { applicationId: app.id, error: "misconfigured", actor: "system" } })]);
    const history = await getDb().select().from(applicationHistory).where(eq(applicationHistory.applicationId, app.id));
    expect(history.filter((h) => h.kind === "message_failed")).toEqual([expect.objectContaining({ actorUserId: null, toValue: "acknowledgment" })]);
    expect((await getApplication(hm, app.id, role.id))?.history.map((h) => h.kind)).toContain("message_failed");
    // Logged without values.
    expect(JSON.stringify(logs.flatMap((l) => l.mock.calls))).not.toMatch(/sam\.quillfeather|Samantha|http/);
  });

  it("E04-REQ-16: without BETTER_AUTH_URL a repeat records what it would have sent as failed (misconfigured): acknowledgment while open, applicant_link once closed", async () => {
    const { role } = await setup();
    const app = await applied(role.id);
    await runTasks();
    await tokensTo();
    vi.stubEnv("BETTER_AUTH_URL", "");
    expect(await apply(role.id)).toEqual({ status: 200, body: { ok: true, message: INTAKE_CONFIRMATION } });
    await getDb()
      .update(application)
      .set({ outcome: "declined", outcomeReason: "Not this time", decidedAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000) })
      .where(eq(application.id, app.id));
    expect(await apply(role.id)).toEqual({ status: 200, body: { ok: true, message: INTAKE_CONFIRMATION } });
    await runTasks();
    // Only the first application's acknowledgment was ever queued.
    expect((await getDb().select().from(message)).map((m) => m.kind)).toEqual(["acknowledgment"]);
    const failed = (await auditEvents()).filter((e) => e.action === "acknowledgment.queue_failed");
    expect(failed.map((e) => e.details)).toEqual([
      { applicationId: app.id, error: "misconfigured", actor: "system" },
      { applicationId: app.id, error: "misconfigured", actor: "system" },
    ]);
    const history = await getDb().select().from(applicationHistory).where(eq(applicationHistory.applicationId, app.id));
    expect(history.filter((h) => h.kind === "message_failed").map((h) => h.toValue).sort()).toEqual(["acknowledgment", "applicant_link"]);
    expect((await auditEvents()).filter((e) => e.action === "application.apply_repeated")).toHaveLength(2);
  });

  it("acknowledgeTx: a person with no email (impossible from the form) gets nothing and keeps no link", async () => {
    const { hm, role } = await setup();
    const id = await addCandidateOk(hm, role.id, { name: "Pat Noemail" });
    const { acknowledgeTx } = await import("@/src/access/acknowledgment");
    expect(await getDb().transaction((tx) => acknowledgeTx(tx, id))).toBeNull();
    expect(await getDb().select().from(applicantLink).where(eq(applicantLink.applicationId, id))).toEqual([]);
    expect(await getDb().select().from(message)).toEqual([]);
  });
});
