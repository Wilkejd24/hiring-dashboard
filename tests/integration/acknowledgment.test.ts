// The email a new or repeat application gets.

import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { describe, expect, it, vi } from "vitest";
import type { CandidateStep } from "@/data/hiring/setup-definition";
import {
  SAM_EMAIL,
  acknowledgmentSubject,
  acknowledgmentText,
  getApplicantPage,
  INTAKE_CONFIRMATION,
  saveSteps,
  submitQuestionnaire,
  message,
  HIRING_PROCESS,
  applicantLink,
  application,
  getDb,
  addCandidateOk,
  auditEvents,
  clearEmails,
  readEmails,
  TEST_BASE_URL,
  SAM,
  apply,
  open,
  runTasks,
  tokensTo,
  setup,
  applied,
  suiteHooks,
} from "./acknowledgment-setup";

const email = vi.hoisted(() => ({
  /** null: the real (capture) transport. Otherwise runs instead of sending. */
  override: null as null | (() => Promise<{ id: string | null }>),
}));

vi.mock("@/data/platform/email", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/data/platform/email")>();
  return {
    ...real,
    sendEmail: vi.fn(async (message: Parameters<typeof real.sendEmail>[0]) => (email.override ? email.override() : real.sendEmail(message))),
  };
});

const queue = vi.hoisted(() => ({ fail: false }));

vi.mock("@/data/comms/messages/system-send", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/data/comms/messages/system-send")>();
  return {
    ...real,
    queueSystemMessageTx: vi.fn(async (...args: Parameters<typeof real.queueSystemMessageTx>) => {
      if (queue.fail) throw new Error(`queue broke for ${SAM_EMAIL}`);
      return real.queueSystemMessageTx(...args);
    }),
  };
});

describe("story 4.5: acknowledgment", () => {
  suiteHooks({ email, queue });

  it("acknowledgmentText: role, no hiring steps or process (hiring manager, 2026-12-16), a to-do line when one is ready, the link and the reply line", () => {
    const steps = [
      { id: "a", kind: "questionnaire" as const, title: "About you" },
      { id: "b", kind: "intro_video" as const, title: "Intro video" },
      { id: "c", kind: "assessments" as const, title: "Assessments" },
    ];
    const text = acknowledgmentText({ roleTitle: "Youth Pastor", steps, openStepIds: ["a"], doneStepIds: ["c"], link: "https://x.example/my/open/T", replies: true });
    expect(text).toBe(
      [
        "Thank you for applying for Youth Pastor at Christ Community Church.",
        "",
        "We have your application and will be in touch.",
        "",
        "There is something for you to do on your application page.",
        "",
        "Your application page (personal; please don't forward it):",
        "https://x.example/my/open/T",
        "",
        "Questions? Reply to this email.",
      ].join("\n"),
    );
    // Nothing ready now: no to-do line; never a steps list or the process.
    const none = acknowledgmentText({ roleTitle: "Organist", steps, openStepIds: [], link: "L", replies: true });
    expect(none).not.toContain("something for you to do");
    for (const t of ["About you", "Intro video", "What happens next", ...HIRING_PROCESS.map((p) => p.title)]) expect(none).not.toContain(t);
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

    const emails = (await readEmails()).filter((e) => e.to === SAM.email); // staff alerts aside (Epic 16 story 1)
    expect(emails).toHaveLength(1);
    expect(emails[0]).toMatchObject({ to: SAM.email, subject: "We received your application for Youth Pastor" });
    const text = emails[0].text;
    expect(text).toContain("Thank you for applying for Youth Pastor");
    for (const p of HIRING_PROCESS) expect(text).not.toContain(p.detail);
    expect(text).toContain("There is something for you to do on your application page.");
    expect(text).not.toContain("Intro video");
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
    const emails = (await readEmails()).filter((e) => e.to === SAM.email); // staff alerts aside (Epic 16 story 1)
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
    // The questionnaire was already sent back and nothing else opens on apply: no to-do line, no steps.
    expect(again.text).not.toContain("something for you to do");
    expect(again.text).not.toContain("About you");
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

  it("acknowledgeTx: a person with no email (impossible from the form) gets nothing and keeps no link", async () => {
    const { hm, role } = await setup();
    const id = await addCandidateOk(hm, role.id, { name: "Pat Noemail" });
    const { acknowledgeTx } = await import("@/data/access/acknowledgment");
    expect(await getDb().transaction((tx) => acknowledgeTx(tx, id))).toBeNull();
    expect(await getDb().select().from(applicantLink).where(eq(applicantLink.applicationId, id))).toEqual([]);
    expect(await getDb().select().from(message)).toEqual([]);
  });
});
