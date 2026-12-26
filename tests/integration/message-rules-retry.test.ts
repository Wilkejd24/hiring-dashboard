// Which messages may be retried or batched, and imported decisions.

import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { describe, expect, it, vi } from "vitest";
import { HIRE_START } from "./onboarding-helpers";
import {
  listMessages,
  resendMessage,
  retryMessage,
  sendDecisionBatch,
  declineApplication,
  recordHire,
  reopenApplication,
  ALREADY_TOLD_RETRY_MESSAGE,
  DECISION_CHANGED_RETRY_MESSAGE,
  NO_DECISION_RETRY_MESSAGE,
  defaultDecisionTemplate,
  message,
  STARTER_TEMPLATES,
  application,
  ownerDb,
  NOT_MOVING_FORWARD,
  WELCOME_ABOARD,
  DAY,
  fast,
  type Actor,
  setup,
  candidate,
  addMessage,
  sendDecision,
  fill,
  screenOf,
  readout,
  setUpFile,
} from "./message-rules-setup";

/**
 * Story 5.5, message-rule hardening (E05-REQ-40..49, OKR-2, INV-5, INV-9):
 * the contact, told, retry, batch and default-template rules read the same
 * way everywhere, and a logged contact can be corrected by the person who
 * logged it or an admin. Email goes to the capture transport; refusals come
 * from a mocked `sendEmail` for chosen addresses. Tests never reach Resend.
 */

const email = vi.hoisted(() => ({ refuse: new Set<string>() }));

vi.mock("@/data/platform/email", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/data/platform/email")>();
  return {
    ...real,
    sendEmail: vi.fn(async (message: Parameters<typeof real.sendEmail>[0]) => {
      if (email.refuse.has(message.to)) throw new real.EmailRefusedError("validation_error");
      return real.sendEmail(message);
    }),
  };
});

setUpFile({ email });

describe("E05-REQ-43: no late decision retry", () => {
  /** Declined two days ago; a Failed decision message and one stuck Sending for a day, both for that decline. */
  async function declinedWithFailedAndStuck(hm: Actor, roleId: string) {
    const sam = await candidate(hm, roleId, "Sam Rivera");
    expect((await declineApplication(hm, sam, { reason: "Not this time" })).ok).toBe(true);
    await ownerDb().update(application).set({ decidedAt: new Date(Date.now() - 2 * DAY) }).where(eq(application.id, sam));
    email.refuse.add("sam@example.org");
    const failed = await sendDecision(hm, sam);
    expect(failed).toMatchObject({ ok: true, data: { status: "failed" } });
    // Story 6.10's confirmed resend applies to it (Sending 23 hours or more).
    const stuck = await addMessage(sam, "decision", "sending", new Date(Date.now() - DAY));
    expect((await listMessages(hm, sam)).map((m) => [m.retryable || m.resendable, m.retryBlocked])).toEqual([
      [true, null],
      [true, null],
    ]);
    return { sam, failedId: failed.ok ? failed.data.messageId : "", stuck };
  }

  const blocked = async (hm: Actor, sam: string) => (await listMessages(hm, sam)).map((m) => [m.id, m.retryable, m.resendable, m.retryBlocked]);
  it("a Failed decision, then told by the batch: Try again is refused and not offered", async () => {
    const { hm, roleId } = await setup();
    const sam = await candidate(hm, roleId, "Sam Rivera");
    expect((await declineApplication(hm, sam, { reason: "Not this time" })).ok).toBe(true);
    email.refuse.add("sam@example.org");
    const failed = await sendDecision(hm, sam);
    expect(failed).toMatchObject({ ok: true, data: { status: "failed" } });
    const failedId = failed.ok ? failed.data.messageId : "";
    expect((await listMessages(hm, sam))[0]).toMatchObject({ id: failedId, retryable: true, retryBlocked: null });

    email.refuse.clear();
    await fill(roleId);
    const batch = await sendDecisionBatch(
      hm,
      roleId,
      { outcome: "declined", templateId: NOT_MOVING_FORWARD.id, subject: "Your application", body: "Thank you, {first name}.", recipients: [{ applicationId: sam, messageId: uuidv7() }] },
      fast,
    );
    expect(batch.ok && batch.data.results.map((r) => r.result)).toEqual(["sent"]);

    expect(await retryMessage(hm, failedId)).toMatchObject({ ok: false, error: { code: "invalid_input", message: ALREADY_TOLD_RETRY_MESSAGE } });
    const item = (await listMessages(hm, sam)).find((m) => m.id === failedId)!;
    expect(item).toMatchObject({ status: "failed", retryable: false, resendable: false, retryBlocked: "told" });
    expect((await ownerDb().select().from(message).where(eq(message.id, failedId)))[0]).toMatchObject({ status: "failed", attempts: 1 });
  });

  it("a Failed decision, then the application reopened: refused, no decision now; a stuck one can't be resent either", async () => {
    const { hm, roleId } = await setup();
    const { sam, failedId, stuck } = await declinedWithFailedAndStuck(hm, roleId);
    expect((await reopenApplication(hm, sam, { reason: "Declined by mistake" })).ok).toBe(true);

    expect(await retryMessage(hm, failedId)).toMatchObject({ ok: false, error: { code: "invalid_input", message: NO_DECISION_RETRY_MESSAGE } });
    expect(await resendMessage(hm, stuck, true)).toMatchObject({ ok: false, error: { code: "invalid_input", message: NO_DECISION_RETRY_MESSAGE } });
    expect(await blocked(hm, sam)).toEqual(
      expect.arrayContaining([
        [failedId, false, false, "no_decision"],
        [stuck, false, false, "no_decision"],
      ]),
    );
  });

  it("a Failed decline message, reopened, then hired (no Sent message for the hire): refused, the decision changed", async () => {
    const { hm, roleId } = await setup();
    const { sam, failedId, stuck } = await declinedWithFailedAndStuck(hm, roleId);
    expect((await reopenApplication(hm, sam, { reason: "Declined by mistake" })).ok).toBe(true);
    expect((await recordHire(hm, sam, { reason: "Best fit", startDate: HIRE_START })).ok).toBe(true);

    expect(await retryMessage(hm, failedId)).toMatchObject({ ok: false, error: { code: "invalid_input", message: DECISION_CHANGED_RETRY_MESSAGE } });
    expect(await resendMessage(hm, stuck, true)).toMatchObject({ ok: false, error: { code: "invalid_input", message: DECISION_CHANGED_RETRY_MESSAGE } });
    expect(await blocked(hm, sam)).toEqual(
      expect.arrayContaining([
        [failedId, false, false, "decision_changed"],
        [stuck, false, false, "decision_changed"],
      ]),
    );
    expect(await ownerDb().select().from(message).where(eq(message.status, "sent"))).toHaveLength(0);
  });

  it("a decision message on an application never decided: refused, no decision now", async () => {
    const { hm, roleId } = await setup();
    const sam = await candidate(hm, roleId, "Sam Rivera");
    const failed = await addMessage(sam, "decision", "failed", new Date());
    expect((await listMessages(hm, sam))[0]).toMatchObject({ retryable: false, retryBlocked: "no_decision" });
    expect(await retryMessage(hm, failed)).toMatchObject({ ok: false, error: { code: "invalid_input", message: NO_DECISION_RETRY_MESSAGE } });
  });

  it("a fresh Sending decision message isn't marked blocked (it isn't retryable yet), even when the candidate is told", async () => {
    const { hm, roleId } = await setup();
    const sam = await candidate(hm, roleId, "Sam Rivera");
    expect((await declineApplication(hm, sam, { reason: "Not this time" })).ok).toBe(true);
    expect(await sendDecision(hm, sam)).toMatchObject({ ok: true, data: { status: "sent" } });
    const fresh = await addMessage(sam, "decision", "sending", new Date());
    const item = (await listMessages(hm, sam)).find((m) => m.id === fresh)!;
    expect(item).toMatchObject({ status: "sending", retryable: false, resendable: false, retryBlocked: null });
  });

  it("an update message is retried as before", async () => {
    const { hm, roleId } = await setup();
    const sam = await candidate(hm, roleId, "Sam Rivera");
    const failed = await addMessage(sam, "update", "failed", new Date());
    expect((await listMessages(hm, sam))[0]).toMatchObject({ retryable: true, retryBlocked: null });
    expect(await retryMessage(hm, failed)).toMatchObject({ ok: true, data: { status: "sent" } });
  });
});

describe("E05-REQ-44: unconfirmed stays out of the batch", () => {
  it("a decision Sending for 10 minutes or more is listed, but the server skips it even when sent", async () => {
    const { hm, roleId } = await setup();
    const sam = await candidate(hm, roleId, "Sam Rivera");
    await ownerDb().update(application).set({ outcome: "declined", outcomeReason: "Reason", decidedAt: new Date(Date.now() - DAY) }).where(eq(application.id, sam));
    await addMessage(sam, "decision", "sending", new Date(Date.now() - 11 * 60_000));
    await fill(roleId);
    expect((await screenOf(hm, roleId)).recipients.map((r) => [r.applicationId, r.unconfirmed])).toEqual([[sam, true]]);
    expect(await readout(hm, roleId)).toMatchObject({ told: 0, waiting: 1 });
    const result = await sendDecisionBatch(
      hm,
      roleId,
      { outcome: "declined", templateId: null, subject: "Your application", body: "Thank you.", recipients: [{ applicationId: sam, messageId: uuidv7() }] },
      fast,
    );
    expect(result.ok && result.data.results.map((r) => r.result)).toEqual(["unconfirmed"]);
    expect(await ownerDb().select().from(message)).toHaveLength(1);
  });
});

describe("E05-REQ-45: no wrong default template", () => {
  const templates = STARTER_TEMPLATES.map((t) => ({ id: t.id, name: t.name, kind: t.kind }));

  it("each outcome starts from its own template; with it retired or renamed, from none", () => {
    expect(defaultDecisionTemplate(templates, "hired")?.id).toBe(WELCOME_ABOARD.id);
    expect(defaultDecisionTemplate(templates, "declined")?.id).toBe(NOT_MOVING_FORWARD.id);
    const retired = templates.filter((t) => t.id !== WELCOME_ABOARD.id);
    expect(defaultDecisionTemplate(retired, "hired")).toBeNull();
    const renamed = templates.map((t) => (t.id === WELCOME_ABOARD.id ? { ...t, name: "Welcome to the team" } : t));
    expect(defaultDecisionTemplate(renamed, "hired")).toBeNull();
    // An update template of the right name is not a decision template.
    expect(defaultDecisionTemplate([{ id: "x", name: "Welcome aboard", kind: "update" }], "hired")).toBeNull();
  });
});

describe("E05-REQ-46: imported decisions", () => {
  it("an imported application decided before its import is left out of the readout and the batch; one decided again after is counted", async () => {
    const { hm, roleId } = await setup();
    const old = await candidate(hm, roleId, "Olive Imported");
    const again = await candidate(hm, roleId, "Ian Again");
    const fresh = await candidate(hm, roleId, "Ana Lopez");
    const importedAt = new Date(Date.now() - 2 * DAY);
    await ownerDb()
      .update(application)
      .set({ origin: "imported", createdAt: importedAt, outcome: "declined", outcomeReason: "Reason", decidedAt: new Date("2026-06-01T15:00:00Z") })
      .where(eq(application.id, old));
    await ownerDb()
      .update(application)
      .set({ origin: "imported", createdAt: importedAt, outcome: "declined", outcomeReason: "Reason", decidedAt: new Date(Date.now() - DAY) })
      .where(eq(application.id, again));
    await ownerDb().update(application).set({ outcome: "hired", outcomeReason: "Reason", decidedAt: new Date(Date.now() - DAY) }).where(eq(application.id, fresh));
    await fill(roleId);
    expect(await readout(hm, roleId)).toEqual({ decided: 2, told: 0, toldWithin: 0, waiting: 2 });
    expect((await screenOf(hm, roleId)).recipients.map((r) => r.applicationId).sort()).toEqual([again, fresh].sort());
    const result = await sendDecisionBatch(
      hm,
      roleId,
      { outcome: "declined", templateId: null, subject: "Your application", body: "Thank you.", recipients: [{ applicationId: old, messageId: uuidv7() }] },
      fast,
    );
    expect(result.ok && result.data.results.map((r) => r.result)).toEqual(["not_decided"]);
  });

  it("an imported application decided at exactly its import time is left out too", async () => {
    const { hm, roleId } = await setup();
    const same = await candidate(hm, roleId, "Sid Same");
    const at = new Date(Date.now() - DAY);
    await ownerDb().update(application).set({ origin: "imported", createdAt: at, outcome: "declined", outcomeReason: "Reason", decidedAt: at }).where(eq(application.id, same));
    await fill(roleId);
    expect(await readout(hm, roleId)).toEqual({ decided: 0, told: 0, toldWithin: 0, waiting: 0 });
    expect((await screenOf(hm, roleId)).recipients).toEqual([]);
  });
});
