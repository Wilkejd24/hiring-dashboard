import { asc, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Story 5.1 (E05-REQ-01..17, 40, INV-8, INV-9, AD-25): send a message from
 * the profile. Email goes to the capture transport; failures come from a
 * mocked `sendEmail`. Tests never reach Resend.
 */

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

const history = vi.hoisted(() => ({ failNext: false }));

vi.mock("@/src/hiring/history", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/src/hiring/history")>();
  return {
    ...real,
    appendHistoryTx: vi.fn(async (...args: Parameters<typeof real.appendHistoryTx>) => {
      if (history.failNext) {
        history.failNext = false;
        throw new Error("history write failed");
      }
      return real.appendHistoryTx(...args);
    }),
  };
});

const { COMMS_ACTOR, withAccess, isAccessRefused } = await import("@/src/access");
const { getApplication, updateApplicant } = await import("@/src/access/candidates");
const { draftMessage, listMessages, listMessageTemplates, queueSystemMessageTx, resendMessage, retryMessage, sendMessage, SystemMessageInputError } = await import(
  "@/src/access/messages"
);
const { message, messageTemplate } = await import("@/src/comms/schema");
const { STARTER_TEMPLATES } = await import("@/src/comms/starter-templates");
const { EmailRefusedError } = await import("@/src/platform/email");
const { applicationHistory } = await import("@/src/hiring/schema");
const { user } = await import("@/src/core/schema");
const { getDb } = await import("@/src/platform/db");
const { actorFor, addCandidateOk, addUser, auditEvents, clearEmails, nonIdDetails, openRole, ownerDb, readEmails, resetDatabase } = await import("./helpers");
const { TEST_DATABASE_URL } = await import("./test-env");

const APPLICATION_UPDATE = STARTER_TEMPLATES[0].id;
const ENUMS = new Set(["update", "decision", "acknowledgment", "applicant_link", "step_sent", "sending", "sent", "failed", "refused", "unreachable", "message.send", "system"]);

type Captured = { to: string; subject: string; text: string; html: string; replyTo?: string; idempotencyKey?: string };

async function setup() {
  const hmRow = await addUser({ email: "justin@example.org", name: "Justin Wilke", appRole: "hiring_manager" });
  const hm = actorFor(hmRow);
  const chad = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  const role = await openRole(hm, "Youth Pastor");
  const sam = await addCandidateOk(hm, role.id, { name: "Sam Rivera", email: "sam@example.org" });
  return { hm, hmRow, chad, role, sam };
}

const EDITED = { templateId: APPLICATION_UPDATE, kind: "update", subject: "Your application, Sam", body: "Hi Sam,\n\nStill reviewing.\n\nJustin" };
/** One opened dialog's Send: its own message id. */
const edited = () => ({ messageId: uuidv7(), ...EDITED });

/** A promise the test settles by hand. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

async function messages() {
  return getDb().select().from(message).orderBy(asc(message.createdAt));
}

async function historyOf(applicationId: string) {
  return getDb().select().from(applicationHistory).where(eq(applicationHistory.applicationId, applicationId)).orderBy(asc(applicationHistory.occurredAt));
}

async function captured(): Promise<Captured[]> {
  return (await readEmails()) as unknown as Captured[];
}

describe("messages", () => {
  beforeEach(async () => {
    email.override = null;
    await resetDatabase();
    await clearEmails();
  });
  afterEach(() => {
    email.override = null;
    vi.restoreAllMocks();
  });

  it("E05-REQ-02: the draft fills Sam, Youth Pastor and Justin from the server's data; kind from the template", async () => {
    const { hm, sam, role } = await setup();
    const result = await draftMessage(hm, sam, APPLICATION_UPDATE);
    expect(result).toMatchObject({ ok: true, data: { templateId: APPLICATION_UPDATE, kind: "update", subject: "Your application for Youth Pastor" } });
    if (!result.ok) return;
    expect(result.data.body).toMatch(/^Hi Sam,\n\nThank you for your interest in the Youth Pastor position/);
    expect(result.data.body).toMatch(/\n\nJustin Wilke\nChrist Community Church$/);
    expect(result.data.body).not.toMatch(/\{/);

    const [drafted] = (await auditEvents()).filter((e) => e.action === "message.drafted");
    expect(drafted).toMatchObject({ outcome: "allowed", actorUserId: hm.userId, recordType: "application", recordId: sam });
    expect(drafted.details).toEqual({ roleId: role.id, templateId: APPLICATION_UPDATE, kind: "update" });
  });

  it("E05-REQ-02: an unknown or retired template is not_found", async () => {
    const { hm, sam } = await setup();
    expect(await draftMessage(hm, sam, "0193c000-0000-7000-8000-0000000000ff")).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await draftMessage(hm, sam, "not-a-uuid")).toMatchObject({ ok: false, error: { code: "not_found" } });
    await ownerDb().update(messageTemplate).set({ retiredAt: new Date() }).where(eq(messageTemplate.id, APPLICATION_UPDATE));
    expect(await draftMessage(hm, sam, APPLICATION_UPDATE)).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect((await listMessageTemplates(hm)).map((t) => t.id)).not.toContain(APPLICATION_UPDATE);
  });

  it("E05-REQ-20: the dialog lists the active starter templates, updates first", async () => {
    const { hm, chad } = await setup();
    expect((await listMessageTemplates(hm)).map((t) => [t.name, t.kind])).toEqual([
      ["Application update", "update"],
      ["Next step", "update"],
      ["Not moving forward", "decision"],
      ["Position filled", "decision"],
      ["Welcome aboard", "decision"],
    ]);
    await expect(listMessageTemplates(chad)).rejects.toSatisfy(isAccessRefused);
  });

  it("E05-REQ-03, 08, 09, 14, INV-8, INV-9: the edited text is stored and sent to the person, Reply-To the sender; history and events carry no text", async () => {
    const { hm, sam, role } = await setup();
    const result = await sendMessage(hm, sam, edited());
    expect(result).toMatchObject({ ok: true, data: { status: "sent", messageId: expect.any(String) } });
    if (!result.ok) return;
    const id = result.data.messageId;

    const [row] = await messages();
    expect(row).toMatchObject({
      id,
      applicationId: sam,
      kind: "update",
      templateId: APPLICATION_UPDATE,
      toEmail: "sam@example.org",
      replyTo: "justin@example.org",
      subject: EDITED.subject,
      body: EDITED.body,
      status: "sent",
      failure: null,
      attempts: 1,
      sentBy: hm.userId,
    });
    expect(row.providerId).toMatch(/^capture-/);
    expect(row.sentAt).toBeInstanceOf(Date);

    const [mail] = await captured();
    expect(mail).toMatchObject({ to: "sam@example.org", subject: EDITED.subject, text: EDITED.body, replyTo: "justin@example.org", idempotencyKey: id });

    const history = await historyOf(sam);
    expect(history.at(-1)).toMatchObject({ kind: "message_sent", actorUserId: hm.userId, toValue: "update", subjectId: id, reason: null, fromValue: null });
    const profile = (await getApplication(hm, sam))!;
    expect(profile.history[0]).toMatchObject({ kind: "message_sent", actorName: "Justin Wilke", to: "Update", reason: null });

    const events = (await auditEvents()).filter((e) => e.action.startsWith("message."));
    expect(events.map((e) => [e.action, e.outcome, e.actorUserId, e.recordId])).toEqual([
      ["message.created", "allowed", hm.userId, id],
      ["message.delivered", "allowed", hm.userId, id],
    ]);
    expect(events[0].details).toEqual({ applicationId: sam, roleId: role.id, templateId: APPLICATION_UPDATE, kind: "update", status: "sending", attempts: 1 });
    expect(events[1].details).toEqual({ applicationId: sam, kind: "update", status: "sent", attempts: 1 });
    for (const e of events) {
      expect(nonIdDetails(e.details, ENUMS)).toEqual([]);
      expect(JSON.stringify(e.details)).not.toMatch(/example\.org|Sam|Justin|Still reviewing/);
    }
  });

  it("E05-REQ-15: the kind is changeable before sending", async () => {
    const { hm, sam } = await setup();
    expect(await sendMessage(hm, sam, { ...edited(), kind: "decision" })).toMatchObject({ ok: true });
    expect((await messages())[0].kind).toBe("decision");
  });

  it("E05-REQ-04: a fill-in left in is refused by name; nothing recorded or sent", async () => {
    const { hm, sam } = await setup();
    const before = (await auditEvents()).length;
    const result = await sendMessage(hm, sam, { ...edited(), body: "Hi {first name}, thanks." });
    expect(result).toMatchObject({ ok: false, error: { code: "invalid_input", message: "Replace {first name} before sending.", fields: { body: expect.stringContaining("{first name}") } } });
    const subject = await sendMessage(hm, sam, { ...edited(), subject: "About {Role Title}" });
    expect(subject).toMatchObject({ ok: false, error: { fields: { subject: "Replace {Role Title} before sending." } } });
    expect(await messages()).toHaveLength(0);
    expect(await captured()).toHaveLength(0);
    expect((await auditEvents()).length).toBe(before);
  });

  it("E05-REQ-05: subject 1-200, body 1-10,000 characters", async () => {
    const { hm, sam } = await setup();
    expect(await sendMessage(hm, sam, { ...edited(), subject: "  " })).toMatchObject({ ok: false, error: { code: "invalid_input", fields: { subject: "Enter a subject." } } });
    expect(await sendMessage(hm, sam, { ...edited(), subject: "x".repeat(201) })).toMatchObject({
      ok: false,
      error: { fields: { subject: "Keep the subject to 200 characters or fewer." } },
    });
    expect(await sendMessage(hm, sam, { ...edited(), body: "x".repeat(10_001) })).toMatchObject({
      ok: false,
      error: { fields: { body: "Keep the message to 10,000 characters or fewer." } },
    });
    expect(await sendMessage(hm, sam, { ...edited(), body: "" })).toMatchObject({ ok: false, error: { fields: { body: "Write the message." } } });
    expect(await messages()).toHaveLength(0);
    expect(await sendMessage(hm, sam, { ...edited(), subject: "x".repeat(200), body: "y".repeat(10_000) })).toMatchObject({ ok: true });
  });

  it("E05-REQ-06, INV-8: the address is read at send: a change after the draft goes to the new address", async () => {
    const { hm, sam } = await setup();
    expect(await draftMessage(hm, sam, APPLICATION_UPDATE)).toMatchObject({ ok: true });
    expect(await updateApplicant(hm, sam, { name: "Sam Rivera", email: "sam.new@example.org" })).toMatchObject({ ok: true });
    await sendMessage(hm, sam, edited());
    expect((await messages())[0].toEmail).toBe("sam.new@example.org");
    expect((await captured())[0].to).toBe("sam.new@example.org");
  });

  it("E05-REQ-07: a person with no email address: invalid_input, no row", async () => {
    const { hm, role } = await setup();
    const noEmail = await addCandidateOk(hm, role.id, { name: "Pat Noemail" });
    const result = await sendMessage(hm, noEmail, edited());
    expect(result).toMatchObject({ ok: false, error: { code: "invalid_input", message: expect.stringContaining("has no email address") } });
    expect(await messages()).toHaveLength(0);
  });

  it.each([
    ["refused", () => new EmailRefusedError("validation_error"), "EmailRefusedError"],
    ["unreachable", () => new Error("fetch failed for sam@example.org"), "Error"],
  ] as const)("E05-REQ-11: the service fails (%s): Failed with the code, history, event; ok with status failed; log has the kind only", async (failure, error, kind) => {
    const { hm, sam } = await setup();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    email.override = async () => {
      throw error();
    };
    const result = await sendMessage(hm, sam, edited());
    expect(result).toMatchObject({ ok: true, data: { status: "failed" } });
    if (!result.ok) return;
    const [row] = await messages();
    expect(row).toMatchObject({ status: "failed", failure, sentAt: null, providerId: null, attempts: 1 });
    expect((await historyOf(sam)).at(-1)).toMatchObject({ kind: "message_failed", toValue: "update", subjectId: row.id });
    const [failed] = (await auditEvents()).filter((e) => e.action === "message.failed");
    expect(failed).toMatchObject({ actorUserId: hm.userId, recordId: row.id });
    expect(failed.details).toEqual({ applicationId: sam, kind: "update", status: "failed", attempts: 1, failure });

    expect(log).toHaveBeenCalledWith("message.send_failed", { messageId: row.id, error: kind });
    expect(JSON.stringify(log.mock.calls)).not.toContain("example.org");
    const [item] = await listMessages(hm, sam);
    expect(item).toMatchObject({ status: "failed", failure, retryable: true });
  });

  it("E05-REQ-12: Try again on a Failed message: same row, attempts 2, same idempotency key, message.retried, then Sent", async () => {
    const { hm, sam } = await setup();
    vi.spyOn(console, "error").mockImplementation(() => {});
    email.override = async () => {
      throw new Error("down");
    };
    const first = await sendMessage(hm, sam, edited());
    if (!first.ok) throw new Error("send failed");
    email.override = null;

    const retried = await retryMessage(hm, first.data.messageId);
    expect(retried).toEqual({ ok: true, data: { messageId: first.data.messageId, status: "sent" } });
    const rows = await messages();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: first.data.messageId, status: "sent", failure: null, attempts: 2 });
    expect((await captured())[0]).toMatchObject({ idempotencyKey: first.data.messageId, to: "sam@example.org", text: EDITED.body });

    const events = (await auditEvents()).filter((e) => e.action.startsWith("message."));
    expect(events.map((e) => e.action)).toEqual(["message.created", "message.failed", "message.retried", "message.delivered"]);
    expect(events[2].details).toMatchObject({ applicationId: sam, kind: "update", fromStatus: "failed", attempts: 2 });
    for (const e of events) expect(nonIdDetails(e.details, ENUMS)).toEqual([]);
    expect((await historyOf(sam)).filter((h) => h.kind.startsWith("message_")).map((h) => h.kind)).toEqual(["message_failed", "message_sent"]);

    // Sent now: a second retry is refused.
    expect(await retryMessage(hm, first.data.messageId)).toMatchObject({ ok: false, error: { code: "invalid_input", message: expect.stringContaining("already sent") } });
  });

  it("E05-REQ-12, AD-25: a Sending message is retried only once 10 minutes old (shown unconfirmed); a late answer to the first attempt changes nothing", async () => {
    const { hm, sam } = await setup();
    // The first attempt hangs in the email service: the row stays Sending.
    const firstAttempt = deferred<{ id: string | null }>();
    email.override = () => firstAttempt.promise;
    const pending = sendMessage(hm, sam, edited());
    await vi.waitFor(async () => expect(await messages()).toHaveLength(1));
    const [row] = await messages();
    expect(row.status).toBe("sending");
    expect((await listMessages(hm, sam))[0]).toMatchObject({ retryable: false, unconfirmed: false });

    expect(await retryMessage(hm, row.id)).toMatchObject({ ok: false, error: { code: "invalid_input", message: expect.stringContaining("already sent") } });
    await ownerDb().execute(sql`UPDATE message SET updated_at = now() - interval '11 minutes' WHERE id = ${row.id}`);
    expect((await listMessages(hm, sam))[0]).toMatchObject({ retryable: true, unconfirmed: true });

    email.override = async () => ({ id: "provider-retry" });
    expect(await retryMessage(hm, row.id)).toMatchObject({ ok: true, data: { status: "sent" } });
    // A stale Sending retry keeps the key: a lost answer must not deliver twice.
    expect((await messages())[0]).toMatchObject({ status: "sent", attempts: 2, providerId: "provider-retry", idempotencyKey: row.id });

    // Now the first attempt answers late: it settles nothing.
    firstAttempt.resolve({ id: "provider-first" });
    expect(await pending).toMatchObject({ ok: true });
    expect((await messages())[0]).toMatchObject({ status: "sent", attempts: 2, providerId: "provider-retry" });
    expect((await historyOf(sam)).filter((h) => h.kind === "message_sent")).toHaveLength(1);
    expect((await auditEvents()).filter((e) => e.action === "message.delivered")).toHaveLength(1);
  });

  it("E05-REQ-12: a retry after `refused` gets a new idempotency key; after `unreachable` it keeps the old one", async () => {
    const { hm, sam } = await setup();
    vi.spyOn(console, "error").mockImplementation(() => {});
    email.override = async () => {
      throw new EmailRefusedError("validation_error");
    };
    const refused = await sendMessage(hm, sam, edited());
    if (!refused.ok) throw new Error("send failed");
    email.override = async () => {
      throw new Error("down");
    };
    expect(await retryMessage(hm, refused.data.messageId)).toMatchObject({ ok: true, data: { status: "failed" } });
    const id = refused.data.messageId;
    expect((await messages())[0]).toMatchObject({ attempts: 2, failure: "unreachable", idempotencyKey: `${id}/2` });
    email.override = null;
    expect(await retryMessage(hm, id)).toMatchObject({ ok: true, data: { status: "sent" } });
    expect((await messages())[0]).toMatchObject({ attempts: 3, status: "sent", idempotencyKey: `${id}/2` });
    expect((await captured())[0]).toMatchObject({ idempotencyKey: `${id}/2` });
  });

  it("the same dialog's Send twice records and sends once; its id on another application is not_found", async () => {
    const { hm, sam, role } = await setup();
    const once = edited();
    const first = await sendMessage(hm, sam, once);
    expect(first).toMatchObject({ ok: true, data: { messageId: once.messageId, status: "sent" } });
    expect(await sendMessage(hm, sam, once)).toEqual({ ok: true, data: { messageId: once.messageId, status: "sent" } });
    expect(await messages()).toHaveLength(1);
    expect(await captured()).toHaveLength(1);
    expect((await auditEvents()).filter((e) => e.action === "message.created")).toHaveLength(1);

    const other = await addCandidateOk(hm, role.id, { name: "Ana Other", email: "ana@example.org" });
    expect(await sendMessage(hm, other, once)).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await messages()).toHaveLength(1);
    expect(await sendMessage(hm, sam, { ...EDITED })).toMatchObject({ ok: false, error: { code: "invalid_input", fields: { messageId: expect.any(String) } } });
  });

  it("a subject with a line break is refused; a retired template is not_found at send", async () => {
    const { hm, sam } = await setup();
    expect(await sendMessage(hm, sam, { ...edited(), subject: "One\nTwo" })).toMatchObject({
      ok: false,
      error: { fields: { subject: "Keep the subject on one line." } },
    });
    await ownerDb().update(messageTemplate).set({ retiredAt: new Date() }).where(eq(messageTemplate.id, APPLICATION_UPDATE));
    expect(await sendMessage(hm, sam, edited())).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await messages()).toHaveLength(0);
  });

  it("an admin can send", async () => {
    const { sam } = await setup();
    const admin = actorFor(await addUser({ email: "ada@example.org", name: "Ada Admin", appRole: "admin" }));
    expect(await sendMessage(admin, sam, edited())).toMatchObject({ ok: true, data: { status: "sent" } });
    expect((await messages())[0]).toMatchObject({ sentBy: admin.userId, replyTo: "ada@example.org" });
  });

  it("AD-25: the send happened but its settle failed: ok with status sending, row stays Sending, logged with ids only", async () => {
    const { hm, sam } = await setup();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    history.failNext = true;
    const result = await sendMessage(hm, sam, edited());
    expect(result).toMatchObject({ ok: true, data: { status: "sending" } });
    if (!result.ok) return;
    expect((await messages())[0]).toMatchObject({ status: "sending", sentAt: null });
    expect(await captured()).toHaveLength(1);
    expect(log).toHaveBeenCalledWith("message.settle_failed", { messageId: result.data.messageId, error: "Error" });
    expect(JSON.stringify(log.mock.calls)).not.toContain("example.org");
  });

  it("E05-REQ-40, D7: an interviewer is refused send, retry and draft (recorded) and still sees the messages", async () => {
    const { hm, chad, sam } = await setup();
    const sent = await sendMessage(hm, sam, edited());
    if (!sent.ok) throw new Error("send failed");

    expect(await sendMessage(chad, sam, edited())).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await retryMessage(chad, sent.data.messageId)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await draftMessage(chad, sam, APPLICATION_UPDATE)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    const refused = (await auditEvents()).filter((e) => e.outcome === "refused");
    expect(refused.map((e) => [e.action, e.actorUserId, e.details])).toEqual([
      ["message.created", chad.userId, { permission: "message.send" }],
      ["message.retried", chad.userId, { permission: "message.send" }],
      ["message.drafted", chad.userId, { permission: "message.send" }],
    ]);
    expect(await messages()).toHaveLength(1);

    const list = await listMessages(chad, sam);
    expect(list).toEqual([
      expect.objectContaining({ id: sent.data.messageId, kind: "update", subject: EDITED.subject, body: EDITED.body, status: "sent", senderName: "Justin Wilke", toEmail: "sam@example.org" }),
    ]);
  });

  it("E05-REQ-13: messages newest first with kind, subject, status, sender and time", async () => {
    const { hm, sam } = await setup();
    await sendMessage(hm, sam, { ...edited(), subject: "First" });
    await sendMessage(hm, sam, { ...edited(), subject: "Second", kind: "decision" });
    const list = await listMessages(hm, sam);
    expect(list.map((m) => [m.subject, m.kind, m.status, m.senderName])).toEqual([
      ["Second", "decision", "sent", "Justin Wilke"],
      ["First", "update", "sent", "Justin Wilke"],
    ]);
    expect(list[0].createdAt).toBeInstanceOf(Date);
  });

  it("AD-25: a demotion between record and settle still settles the delivered message, as the sender", async () => {
    const { hm, hmRow, sam } = await setup();
    email.override = async () => {
      await getDb().update(user).set({ appRole: "interviewer" }).where(eq(user.id, hmRow.id));
      return { id: "provider-1" };
    };
    expect(await sendMessage(hm, sam, edited())).toMatchObject({ ok: true, data: { status: "sent" } });
    expect((await messages())[0]).toMatchObject({ status: "sent", providerId: "provider-1" });
    const [delivered] = (await auditEvents()).filter((e) => e.action === "message.delivered");
    expect(delivered).toMatchObject({ actorUserId: hm.userId, outcome: "allowed" });
  });

});

describe("story 6.10: a stuck message can't send twice", () => {
  beforeEach(async () => {
    email.override = null;
    await resetDatabase();
    await clearEmails();
  });
  afterEach(() => {
    email.override = null;
    vi.restoreAllMocks();
  });

  /** A message delivered but never settled (the settle failed): it stays Sending, created and last tried `age` ago. */
  async function stuck(hm: Awaited<ReturnType<typeof setup>>["hm"], sam: string, age: string) {
    vi.spyOn(console, "error").mockImplementation(() => {});
    history.failNext = true;
    const sent = await sendMessage(hm, sam, edited());
    if (!sent.ok || sent.data.status !== "sending") throw new Error("expected a stuck message");
    await ownerDb().execute(sql`UPDATE message SET updated_at = now() - ${age}::interval, created_at = now() - ${age}::interval WHERE id = ${sent.data.messageId}`);
    await clearEmails();
    return sent.data.messageId;
  }

  it("a same-key retry chain can't outrun the window: created 25 hours ago, last tried 2 hours ago, plain retry refused", async () => {
    const { hm, sam } = await setup();
    const id = await stuck(hm, sam, "2 hours");
    await ownerDb().execute(sql`UPDATE message SET created_at = now() - interval '25 hours' WHERE id = ${id}`);
    expect((await listMessages(hm, sam))[0]).toMatchObject({ retryable: false, resendable: true });
    expect(await retryMessage(hm, id)).toMatchObject({ ok: false });
    expect(await captured()).toHaveLength(0);
  });

  it("Sending 22 hours: plain retry sends with the same key", async () => {
    const { hm, sam } = await setup();
    const id = await stuck(hm, sam, "22 hours");
    expect((await listMessages(hm, sam))[0]).toMatchObject({ retryable: true, resendable: false, unconfirmed: true });
    expect(await retryMessage(hm, id)).toEqual({ ok: true, data: { messageId: id, status: "sent" } });
    expect((await messages())[0]).toMatchObject({ status: "sent", attempts: 2, idempotencyKey: id });
    expect((await captured())[0]).toMatchObject({ idempotencyKey: id });
    const [retried] = (await auditEvents()).filter((e) => e.action === "message.retried");
    expect(retried.details).not.toHaveProperty("confirmedUnreceived");
    // A confirmed resend is not for this message.
    expect(await resendMessage(hm, id, true)).toMatchObject({ ok: false, error: { code: "invalid_input" } });
  });

  it("Sending 23 hours: plain retry refused, nothing sent; shown as resendable", async () => {
    const { hm, sam } = await setup();
    const id = await stuck(hm, sam, "23 hours");
    expect((await listMessages(hm, sam))[0]).toMatchObject({ retryable: false, resendable: true, unconfirmed: true });
    expect(await retryMessage(hm, id)).toEqual({
      ok: false,
      error: { code: "invalid_input", message: expect.stringContaining("may have reached the candidate") },
    });
    expect((await messages())[0]).toMatchObject({ status: "sending", attempts: 1, idempotencyKey: id });
    expect(await captured()).toHaveLength(0);
    expect((await auditEvents()).filter((e) => e.action === "message.retried" && e.outcome === "allowed")).toHaveLength(0);
  });

  it("Sending 30 hours: the confirmed resend uses a new key and records confirmedUnreceived", async () => {
    const { hm, sam, role } = await setup();
    const id = await stuck(hm, sam, "30 hours");
    // Not confirmed: refused before anything is recorded.
    expect(await resendMessage(hm, id, false)).toMatchObject({ ok: false, error: { code: "invalid_input", fields: { confirmed: expect.any(String) } } });
    expect(await resendMessage(hm, id, "true")).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    expect(await captured()).toHaveLength(0);

    expect(await resendMessage(hm, id, true)).toEqual({ ok: true, data: { messageId: id, status: "sent" } });
    expect((await messages())[0]).toMatchObject({ status: "sent", attempts: 2, idempotencyKey: `${id}/2` });
    const mail = await captured();
    expect(mail).toHaveLength(1);
    expect(mail[0]).toMatchObject({ idempotencyKey: `${id}/2`, to: "sam@example.org" });
    const events = (await auditEvents()).filter((e) => e.action === "message.retried");
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ outcome: "allowed", actorUserId: hm.userId, recordId: id });
    expect(events[0].details).toEqual({ applicationId: sam, roleId: role.id, kind: "update", fromStatus: "sending", attempts: 2, confirmedUnreceived: true });
    expect(nonIdDetails(events[0].details, ENUMS)).toEqual([]);
    // Sent now: neither path sends it again.
    expect(await resendMessage(hm, id, true)).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    expect(await retryMessage(hm, id)).toMatchObject({ ok: false, error: { code: "invalid_input" } });
  });

  it("a Failed message is retried as before; a confirmed resend of it is refused", async () => {
    const { hm, sam } = await setup();
    vi.spyOn(console, "error").mockImplementation(() => {});
    email.override = async () => {
      throw new Error("down");
    };
    const first = await sendMessage(hm, sam, edited());
    if (!first.ok) throw new Error("send failed");
    email.override = null;
    const id = first.data.messageId;
    await ownerDb().execute(sql`UPDATE message SET updated_at = now() - interval '30 hours' WHERE id = ${id}`);
    expect((await listMessages(hm, sam))[0]).toMatchObject({ retryable: true, resendable: false });
    expect(await resendMessage(hm, id, true)).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    expect(await retryMessage(hm, id)).toMatchObject({ ok: true, data: { status: "sent" } });
    expect((await messages())[0]).toMatchObject({ attempts: 2, idempotencyKey: id });
  });

  it("an interviewer is refused the resend, recorded; nothing sent", async () => {
    const { hm, chad, sam } = await setup();
    const id = await stuck(hm, sam, "30 hours");
    expect(await resendMessage(chad, id, true)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    const refused = (await auditEvents()).filter((e) => e.outcome === "refused");
    expect(refused.map((e) => [e.action, e.actorUserId, e.details])).toEqual([["message.retried", chad.userId, { permission: "message.send" }]]);
    expect((await listMessages(chad, sam))[0]).toMatchObject({ status: "sending", resendable: true });
    expect((await messages())[0]).toMatchObject({ status: "sending", attempts: 1 });
    expect(await captured()).toHaveLength(0);
  });
});

describe("E04 contract: queueSystemMessageTx (system sends in the caller's transaction)", () => {
  const LINK = "https://hiring.example.org/a/secret-token-123";
  const input = (applicationId: string) => ({
    applicationId,
    kind: "applicant_link" as const,
    subject: "Your application link",
    body: `Hi Sam,\n\nOpen your application: ${LINK}\n\nThanks.`,
    redact: [LINK],
  });

  beforeEach(async () => {
    email.override = null;
    await resetDatabase();
    await clearEmails();
  });
  afterEach(() => {
    email.override = null;
    delete process.env.EMAIL_REPLY_TO;
    vi.restoreAllMocks();
  });

  it("stores the redacted copy, sends the real text after commit, settles as the system actor", async () => {
    const { sam, role } = await setup();
    process.env.EMAIL_REPLY_TO = "hiring@example.org";
    const queued = await getDb().transaction((tx) => queueSystemMessageTx(tx, COMMS_ACTOR, input(sam)));
    expect(queued).not.toBeNull();
    const [stored] = await messages();
    expect(stored).toMatchObject({
      id: queued!.messageId,
      kind: "applicant_link",
      status: "sending",
      redacted: true,
      sentBy: null,
      templateId: null,
      replyTo: "hiring@example.org",
      toEmail: "sam@example.org",
      body: "Hi Sam,\n\nOpen your application: [personal link]\n\nThanks.",
    });
    expect(await captured()).toHaveLength(0);

    expect(await queued!.send()).toBe("sent");
    const [mail] = await captured();
    expect(mail).toMatchObject({ to: "sam@example.org", replyTo: "hiring@example.org", idempotencyKey: queued!.messageId });
    expect(mail.text).toContain(LINK);
    expect(mail.html).toContain("secret-token-123");
    const [row] = await messages();
    expect(row).toMatchObject({ status: "sent", redacted: true });
    expect(JSON.stringify(row)).not.toContain("secret-token-123");

    expect((await historyOf(sam)).at(-1)).toMatchObject({ kind: "message_sent", actorUserId: null, toValue: "applicant_link" });
    const events = (await auditEvents()).filter((e) => e.action.startsWith("message."));
    expect(events.map((e) => [e.action, e.actorUserId])).toEqual([
      ["message.created", null],
      ["message.delivered", null],
    ]);
    expect(events[0].details).toEqual({ applicationId: sam, roleId: role.id, kind: "applicant_link", status: "sending", attempts: 1, redacted: true, actor: "system" });
    expect(events[1].details).toEqual({ applicationId: sam, kind: "applicant_link", status: "sent", attempts: 1, actor: "system" });
    for (const e of events) {
      expect(nonIdDetails(e.details, ENUMS)).toEqual([]);
      expect(JSON.stringify(e.details)).not.toContain("secret-token");
    }
  });

  it("no redact strings: stored as sent, redacted false; Reply-To none without EMAIL_REPLY_TO", async () => {
    const { sam } = await setup();
    const queued = await getDb().transaction((tx) =>
      queueSystemMessageTx(tx, COMMS_ACTOR, { applicationId: sam, kind: "acknowledgment", subject: "We got it", body: "Thanks, Sam." }),
    );
    expect(await queued!.send()).toBe("sent");
    expect((await messages())[0]).toMatchObject({ kind: "acknowledgment", redacted: false, replyTo: null, body: "Thanks, Sam.", status: "sent" });
    expect((await captured())[0].replyTo).toBeUndefined();
  });

  it("the caller's rollback stores nothing, records nothing and sends nothing", async () => {
    const { sam } = await setup();
    const before = (await auditEvents()).length;
    let queued: Awaited<ReturnType<typeof queueSystemMessageTx>> = null;
    await expect(
      getDb().transaction(async (tx) => {
        queued = await queueSystemMessageTx(tx, COMMS_ACTOR, input(sam));
        throw new Error("caller failed");
      }),
    ).rejects.toThrow("caller failed");
    expect(queued).not.toBeNull();
    expect(await messages()).toHaveLength(0);
    expect((await auditEvents()).length).toBe(before);
    expect(await captured()).toHaveLength(0);
  });

  it("a person with no email address: null, nothing stored", async () => {
    const { hm, role } = await setup();
    const noEmail = await addCandidateOk(hm, role.id, { name: "Pat Noemail" });
    const before = (await auditEvents()).length;
    expect(await getDb().transaction((tx) => queueSystemMessageTx(tx, COMMS_ACTOR, input(noEmail)))).toBeNull();
    expect(await messages()).toHaveLength(0);
    expect((await auditEvents()).length).toBe(before);
  });

  it("a failed redacted message is not offered or allowed Try again", async () => {
    const { hm, sam } = await setup();
    vi.spyOn(console, "error").mockImplementation(() => {});
    email.override = async () => {
      throw new EmailRefusedError("validation_error");
    };
    const queued = await getDb().transaction((tx) => queueSystemMessageTx(tx, COMMS_ACTOR, input(sam)));
    expect(await queued!.send()).toBe("failed");
    email.override = null;
    const [row] = await messages();
    expect(row).toMatchObject({ status: "failed", failure: "refused", redacted: true });
    expect((await listMessages(hm, sam))[0]).toMatchObject({ redacted: true, retryable: false });
    expect(await retryMessage(hm, row.id)).toEqual({
      ok: false,
      error: { code: "invalid_input", message: "This message held a personal link. Send a new one instead." },
    });
    expect(await captured()).toHaveLength(0);
  });

  it("story 6.10: a redacted message stuck Sending 23 hours is not resendable; a resend is refused", async () => {
    const { hm, sam } = await setup();
    const hang = deferred<{ id: string | null }>();
    email.override = () => hang.promise;
    const queued = await getDb().transaction((tx) => queueSystemMessageTx(tx, COMMS_ACTOR, input(sam)));
    const sending = queued!.send();
    await ownerDb().execute(sql`UPDATE message SET updated_at = now() - interval '23 hours'`);
    const [row] = await messages();
    expect(row).toMatchObject({ status: "sending", redacted: true });
    expect((await listMessages(hm, sam))[0]).toMatchObject({ retryable: false, resendable: false, unconfirmed: true });
    expect(await resendMessage(hm, row.id, true)).toEqual({
      ok: false,
      error: { code: "invalid_input", message: "This message held a personal link. Send a new one instead." },
    });
    expect((await messages())[0]).toMatchObject({ attempts: 1 });
    hang.resolve({ id: null });
    await sending;
  });

  it("a subject or body out of bounds throws SystemMessageInputError before any SQL; the caller's transaction goes on", async () => {
    const { sam } = await setup();
    const bad = [
      { subject: "", body: "x" },
      { subject: "x".repeat(201), body: "x" },
      { subject: "Line\nbreak", body: "x" },
      { subject: "x", body: "y".repeat(10_001) },
      { subject: "x", body: "   " },
    ];
    for (const b of bad) {
      await getDb().transaction(async (tx) => {
        await expect(queueSystemMessageTx(tx, COMMS_ACTOR, { applicationId: sam, kind: "acknowledgment", ...b })).rejects.toBeInstanceOf(SystemMessageInputError);
        // The transaction is not aborted: the next statement runs.
        await tx.execute(sql`select 1`);
      });
    }
    // A short link hidden as "[personal link]" can push the stored body over the limit.
    await getDb().transaction(async (tx) => {
      await expect(
        queueSystemMessageTx(tx, COMMS_ACTOR, { applicationId: sam, kind: "applicant_link", subject: "x", body: `${"y".repeat(9_995)}LINK`, redact: ["LINK"] }),
      ).rejects.toBeInstanceOf(SystemMessageInputError);
      await tx.execute(sql`select 1`);
    });
    expect(await messages()).toHaveLength(0);
  });

  it("withAccess still refuses the comms system actor", async () => {
    await expect(withAccess(COMMS_ACTOR, { permission: "message.send", action: "message.created", record: { type: "message" } }, async () => 1)).rejects.toSatisfy(
      isAccessRefused,
    );
  });
});

describe("E05-REQ-16: a freshly migrated database holds the five starter templates", () => {
  const DB = `hiring_dashboard_messages_seed_${process.pid}`;
  const url = (() => {
    const u = new URL(TEST_DATABASE_URL);
    u.pathname = `/${DB}`;
    return u.toString();
  })();

  it("matches src/comms/starter-templates.ts exactly", async () => {
    // A FORCE drop terminates any backend still attached; an idle pg client that
    // receives that 57P01 emits 'error', which must not become an unhandled error.
    const ignoreTerminated = () => {};
    const admin = new Pool({ connectionString: TEST_DATABASE_URL });
    admin.on("error", ignoreTerminated);
    try {
      await admin.query(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
      await admin.query(`CREATE DATABASE ${DB}`);
      const pool = new Pool({ connectionString: url });
      pool.on("error", ignoreTerminated);
      try {
        await migrate(drizzle({ client: pool }), { migrationsFolder: "db/migrations" });
        const { rows } = await pool.query(
          "SELECT id, name, kind::text AS kind, subject, body, retired_at, created_by FROM message_template ORDER BY id",
        );
        // The Welcome and Welcome reminder templates (Epic 8) are added by the app on first use, not by a migration (ensureWelcomeTemplateTx).
        expect(rows).toEqual(STARTER_TEMPLATES.filter((t) => t.kind !== "welcome" && t.kind !== "welcome_reminder").map((t) => ({ ...t, retired_at: null, created_by: null })));
      } finally {
        await pool.end();
      }
    } finally {
      await admin.query(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
      await admin.end();
    }
  }, 60_000);
});
