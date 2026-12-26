// Drafting and sending a message.

import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import {
  isAccessRefused,
  getApplication,
  updateApplicant,
  draftMessage,
  listMessages,
  listMessageTemplates,
  sendMessage,

  messageTemplate,
  EmailRefusedError,
  addCandidateOk,
  auditEvents,
  nonIdDetails,
  ownerDb,
  APPLICATION_UPDATE,
  ENUMS,
  setup,
  EDITED,
  edited,
  messages,
  historyOf,
  captured,
  suiteHooks,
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

describe("messages", () => {
  suiteHooks({ email });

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
});
