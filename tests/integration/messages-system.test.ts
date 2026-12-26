// System sends inside the caller's transaction.

import { sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  COMMS_ACTOR,
  withAccess,
  isAccessRefused,
  listMessages,
  queueSystemMessageTx,
  resendMessage,
  retryMessage,
  SystemMessageInputError,

  EmailRefusedError,
  getDb,
  addCandidateOk,
  auditEvents,
  clearEmails,
  nonIdDetails,
  ownerDb,
  resetDatabase,
  ENUMS,
  setup,
  deferred,
  messages,
  historyOf,
  captured,
} from "./messages-setup";

/**
 * Story 5.1 (E05-REQ-01..17, 40, INV-8, INV-9, AD-25): send a message from
 * the profile. Email goes to the capture transport; failures come from a
 * mocked `sendEmail`. Tests never reach Resend.
 */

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

const history = vi.hoisted(() => ({ failNext: false }));

vi.mock("@/data/hiring/history", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/data/hiring/history")>();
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
