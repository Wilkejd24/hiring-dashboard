// Acknowledgments that are skipped, fail or can't be sent.

import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import {
  SAM_EMAIL,
  getApplication,
  confirmImport,
  previewImport,
  listMessages,
  INTAKE_CONFIRMATION,
  message,
  applicantLink,
  application,
  applicationHistory,
  getDb,
  addCandidateOk,
  auditEvents,
  readEmails,
  SAM,
  apply,
  logs,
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
});
