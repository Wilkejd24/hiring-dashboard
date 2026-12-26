import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HIRE_START } from "./onboarding-helpers";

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

const { archiveCandidate, getApplication } = await import("@/data/access/candidates");
const {
  correctContact,
  listContacts,
  listDecisionRecipients,
  listMessages,
  logContact,
  resendMessage,
  retryMessage,
  sendDecisionBatch,
  sendMessage,
} = await import("@/data/access/messages");
const { declineApplication, recordHire, reopenApplication } = await import("@/data/access/moves");
const { getRole, listRoles } = await import("@/data/access/roles");
const { NOT_LOGGER_MESSAGE, REASON_REQUIRED, REASON_TOO_LONG, FUTURE_CONTACT_DATE, OLD_CONTACT_DATE } = await import("@/data/comms/contacts");
const { ALREADY_TOLD_RETRY_MESSAGE, DECISION_CHANGED_RETRY_MESSAGE, NO_DECISION_RETRY_MESSAGE } = await import("@/data/comms/messages/refusals");
const { defaultDecisionTemplate } = await import("@/data/comms/model");
const { loggedContact, message } = await import("@/data/comms/schema");
const { STARTER_TEMPLATES } = await import("@/data/comms/starter-templates");
const { application, applicationHistory, role } = await import("@/data/hiring/schema");
const { actorFor, addCandidateOk, addUser, auditEvents, clearEmails, nonIdDetails, openRole, ownerDb, resetDatabase } = await import("./helpers");

const NOT_MOVING_FORWARD = STARTER_TEMPLATES.find((t) => t.name === "Not moving forward")!;
const WELCOME_ABOARD = STARTER_TEMPLATES.find((t) => t.name === "Welcome aboard")!;
const DAY = 86_400_000;
const fast = { intervalMs: 0 };

type Actor = ReturnType<typeof actorFor>;

async function setup() {
  const hm = actorFor(await addUser({ email: "justin@example.org", name: "Justin Wilke", appRole: "hiring_manager" }));
  const hm2 = actorFor(await addUser({ email: "maria@example.org", name: "Maria Other", appRole: "hiring_manager" }));
  const admin = actorFor(await addUser({ email: "admin@example.org", name: "Ada Admin", appRole: "admin" }));
  const chad = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  const r = await openRole(hm, "Youth Pastor");
  return { hm, hm2, admin, chad, roleId: r.id };
}

const candidate = (hm: Actor, roleId: string, name: string) =>
  addCandidateOk(hm, roleId, { name, email: `${name.split(" ")[0].toLowerCase()}@example.org` });

async function addMessage(applicationId: string, kind: "update" | "decision" | "applicant_link" | "step_sent", status: "sent" | "failed" | "sending", at: Date) {
  const id = uuidv7();
  await ownerDb()
    .insert(message)
    .values({
      id,
      applicationId,
      kind,
      toEmail: "x@example.org",
      subject: "Hello",
      body: "Hi",
      status,
      idempotencyKey: id,
      sentAt: status === "sent" ? at : null,
      failure: status === "failed" ? "refused" : null,
      createdAt: at,
      updatedAt: at,
    });
  return id;
}

const sendDecision = (hm: Actor, applicationId: string) =>
  sendMessage(hm, applicationId, { messageId: uuidv7(), templateId: null, kind: "decision", subject: "Your application", body: "Thank you for applying." });

async function fill(roleId: string) {
  await ownerDb().update(role).set({ status: "filled", attachmentCount: 0 }).where(eq(role.id, roleId));
}

async function screenOf(actor: Actor, roleId: string) {
  const screen = await listDecisionRecipients(actor, roleId);
  if (!screen || screen === "not_ended") throw new Error(`no screen: ${screen}`);
  return screen;
}

const readout = async (actor: Actor, roleId: string, now?: Date) => (await getRole(actor, roleId, now))!.decisionReadout;

beforeEach(async () => {
  await resetDatabase();
  await clearEmails();
  email.refuse.clear();
});
afterEach(() => {
  email.refuse.clear();
});

describe("E05-REQ-41: an applicant's own link request isn't contact", () => {
  /** Noon in Chicago on 2026-12-15. */
  const NOW = new Date("2026-12-15T18:00:00Z");

  it("created 20 days ago, Sent applicant_link today: still flagged, 20 days; a Sent step yesterday resets the clock", async () => {
    const { hm, roleId } = await setup();
    const ana = await candidate(hm, roleId, "Ana Lopez");
    const ben = await candidate(hm, roleId, "Ben Ortiz");
    for (const id of [ana, ben]) await ownerDb().update(application).set({ createdAt: new Date(NOW.getTime() - 20 * DAY) }).where(eq(application.id, id));
    await addMessage(ana, "applicant_link", "sent", new Date(NOW.getTime() - 60_000));
    await addMessage(ben, "step_sent", "sent", new Date(NOW.getTime() - DAY));

    const page = (await getRole(hm, roleId, NOW))!;
    expect(page.lastContact[ana]).toEqual({ lastContactOn: "2026-11-25", daysSinceContact: 20, noContact: true });
    expect(page.lastContact[ben]).toEqual({ lastContactOn: "2026-12-14", daysSinceContact: 1, noContact: false });
    expect((await listRoles(hm, NOW)).find((r) => r.id === roleId)!.noContactCount).toBe(1);
    expect((await listContacts(hm, ana, NOW)).lastContact).toMatchObject({ daysSinceContact: 20, noContact: true });
  });
});

describe("E05-REQ-42: told for this decision", () => {
  it("declined, Sent a decision, reopened, then hired: untold for the hire; the readout, the batch and the profile agree", async () => {
    const { hm, roleId } = await setup();
    const sam = await candidate(hm, roleId, "Sam Rivera");
    expect((await declineApplication(hm, sam, { reason: "Not this time" })).ok).toBe(true);
    expect(await sendDecision(hm, sam)).toMatchObject({ ok: true, data: { status: "sent" } });
    expect((await listContacts(hm, sam)).decisionTold).toBe(true);

    expect((await reopenApplication(hm, sam, { reason: "Declined by mistake" })).ok).toBe(true);
    expect((await listContacts(hm, sam)).decisionTold).toBe(false);
    expect((await recordHire(hm, sam, { reason: "Best fit", startDate: HIRE_START })).ok).toBe(true);
    expect((await listContacts(hm, sam)).decisionTold).toBe(false);

    await fill(roleId);
    expect(await readout(hm, roleId)).toEqual({ decided: 1, told: 0, toldWithin: 0, waiting: 1 });
    expect((await screenOf(hm, roleId)).recipients.map((r) => [r.applicationId, r.outcome, r.unconfirmed])).toEqual([[sam, "hired", false]]);

    // Told for the hire: Welcome aboard from the batch.
    const sent = await sendDecisionBatch(
      hm,
      roleId,
      { outcome: "hired", templateId: WELCOME_ABOARD.id, subject: "Welcome, {first name}", body: "Welcome aboard!", recipients: [{ applicationId: sam, messageId: uuidv7() }] },
      fast,
    );
    expect(sent.ok && sent.data.results.map((r) => r.result)).toEqual(["sent"]);
    expect(await readout(hm, roleId)).toEqual({ decided: 1, told: 1, toldWithin: 1, waiting: 0 });
    expect((await listContacts(hm, sam)).decisionTold).toBe(true);
  });

  it("a logged decision ticked before any outcome doesn't tell the later decline", async () => {
    const { hm, roleId } = await setup();
    const sam = await candidate(hm, roleId, "Sam Rivera");
    const earlier = new Date(Date.now() - 60 * 60_000);
    expect((await logContact(hm, sam, { contactedOn: "2026-12-14", way: "phone", isDecision: true }, earlier)).ok).toBe(true);
    expect((await declineApplication(hm, sam, { reason: "Not this time" })).ok).toBe(true);
    expect((await listContacts(hm, sam)).decisionTold).toBe(false);
    await fill(roleId);
    expect(await readout(hm, roleId)).toEqual({ decided: 1, told: 0, toldWithin: 0, waiting: 1 });
    expect((await screenOf(hm, roleId)).recipients.map((r) => r.applicationId)).toEqual([sam]);
  });

  it("AD-29: declined Monday; on Tuesday a decision contact dated last Friday is logged: told, within 5 business days", async () => {
    const { hm, roleId } = await setup();
    const sam = await candidate(hm, roleId, "Sam Rivera");
    const MON = new Date("2026-12-14T16:00:00Z");
    const TUE = new Date("2026-12-15T16:00:00Z");
    await ownerDb().update(application).set({ outcome: "declined", outcomeReason: "Reason", decidedAt: MON }).where(eq(application.id, sam));
    expect((await logContact(hm, sam, { contactedOn: "2026-12-11", way: "phone", isDecision: true }, TUE)).ok).toBe(true);
    await fill(roleId);
    expect(await readout(hm, roleId)).toEqual({ decided: 1, told: 1, toldWithin: 1, waiting: 0 });
  });

  it("a decision contact logged by code before migration 0028 (no mark) counts from when it was recorded", async () => {
    const { hm, roleId } = await setup();
    const sam = await candidate(hm, roleId, "Sam Rivera");
    await ownerDb().update(application).set({ outcome: "declined", outcomeReason: "Reason", decidedAt: new Date(Date.now() - DAY) }).where(eq(application.id, sam));
    await ownerDb().insert(loggedContact).values({ id: uuidv7(), applicationId: sam, contactedOn: "2026-12-14", way: "phone", isDecision: true, loggedBy: hm.userId });
    await fill(roleId);
    expect(await readout(hm, roleId)).toMatchObject({ decided: 1, told: 1 });
  });
});

describe("E05-REQ-43: no late decision retry", () => {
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

describe("E05-REQ-47..49: correct a logged contact", () => {
  const ENUMS = new Set(["contactedOn", "isDecision", "message.send", "not_logger"]);

  async function logged(hm: Actor, applicationId: string, on: string, isDecision = false) {
    const result = await logContact(hm, applicationId, { contactedOn: on, way: "phone", note: "Called about the role", isDecision });
    if (!result.ok) throw new Error(result.error.message);
    return result.data.contactId;
  }

  it("the logger corrects the date with a reason: saved, History shows old → new with the reason, the flag uses the new date", async () => {
    const { hm, roleId } = await setup();
    const NOW = new Date("2026-12-15T18:00:00Z");
    const sam = await candidate(hm, roleId, "Sam Rivera");
    await ownerDb().update(application).set({ createdAt: new Date(NOW.getTime() - 30 * DAY) }).where(eq(application.id, sam));
    const contactId = await logged(hm, sam, "2026-12-03");
    expect((await getRole(hm, roleId, NOW))!.lastContact[sam]).toMatchObject({ lastContactOn: "2026-12-03", daysSinceContact: 12, noContact: false });

    expect(await correctContact(hm, contactId, { contactedOn: "2026-12-01", isDecision: false, reason: "Wrong day picked" }, NOW)).toEqual({ ok: true, data: { changed: true } });
    const [row] = await ownerDb().select().from(loggedContact).where(eq(loggedContact.id, contactId));
    expect(row).toMatchObject({ contactedOn: "2026-12-01", isDecision: false, decisionMarkedAt: null, way: "phone", note: "Called about the role" });
    expect((await getRole(hm, roleId, NOW))!.lastContact[sam]).toMatchObject({ lastContactOn: "2026-12-01", daysSinceContact: 14, noContact: true });

    const [entry] = await ownerDb().select().from(applicationHistory).where(eq(applicationHistory.kind, "contact_corrected"));
    expect(entry).toMatchObject({
      actorUserId: hm.userId,
      subjectId: contactId,
      fromValue: "date=2026-12-03;decision=no",
      toValue: "date=2026-12-01;decision=no",
      reason: "Wrong day picked",
    });
    const profile = (await getApplication(hm, sam, roleId))!;
    expect(profile.history[0]).toMatchObject({ kind: "contact_corrected", actorName: "Justin Wilke", reason: "Wrong day picked" });

    // INV-9: ids, enums and the changed fields' names only: never the reason or the note.
    const [event] = (await auditEvents()).filter((e) => e.action === "contact.corrected");
    expect(event).toMatchObject({ outcome: "allowed", actorUserId: hm.userId, recordType: "logged_contact", recordId: contactId });
    expect(event.details).toEqual({ applicationId: sam, roleId, changed: ["contactedOn"], isDecision: false });
    expect(nonIdDetails(event.details as Record<string, unknown>, ENUMS)).toEqual([]);
    expect(JSON.stringify(event.details)).not.toMatch(/Wrong day|Called/);
  });

  it("an admin flips the decision tick of another user's contact: the readout counts it told", async () => {
    const { hm, admin, roleId } = await setup();
    const sam = await candidate(hm, roleId, "Sam Rivera");
    expect((await declineApplication(hm, sam, { reason: "Not this time" })).ok).toBe(true);
    const contactId = await logged(hm, sam, "2026-12-14");
    await fill(roleId);
    expect(await readout(hm, roleId)).toMatchObject({ told: 0, waiting: 1 });

    expect(await correctContact(admin, contactId, { contactedOn: "2026-12-14", isDecision: true, reason: "This call gave the decision" })).toEqual({ ok: true, data: { changed: true } });
    const [row] = await ownerDb().select().from(loggedContact).where(eq(loggedContact.id, contactId));
    expect(row.isDecision).toBe(true);
    expect(row.decisionMarkedAt).toBeInstanceOf(Date);
    expect(await readout(hm, roleId)).toMatchObject({ told: 1, waiting: 0 });
    expect((await listContacts(hm, sam)).decisionTold).toBe(true);
    const [entry] = await ownerDb().select().from(applicationHistory).where(eq(applicationHistory.kind, "contact_corrected"));
    expect(entry).toMatchObject({ actorUserId: admin.userId, fromValue: "date=2026-12-14;decision=no", toValue: "date=2026-12-14;decision=yes" });

    // Off again: the mark is cleared and the candidate is untold.
    expect((await correctContact(admin, contactId, { contactedOn: "2026-12-14", isDecision: false, reason: "Ticked the wrong call" })).ok).toBe(true);
    expect((await ownerDb().select().from(loggedContact).where(eq(loggedContact.id, contactId)))[0].decisionMarkedAt).toBeNull();
    expect(await readout(hm, roleId)).toMatchObject({ told: 0, waiting: 1 });
  });

  it("the same values record nothing", async () => {
    const { hm, roleId } = await setup();
    const sam = await candidate(hm, roleId, "Sam Rivera");
    const contactId = await logged(hm, sam, "2026-12-14");
    expect(await correctContact(hm, contactId, { contactedOn: "2026-12-14", isDecision: false, reason: "No change" })).toEqual({ ok: true, data: { changed: false } });
    expect(await ownerDb().select().from(applicationHistory).where(eq(applicationHistory.kind, "contact_corrected"))).toHaveLength(0);
    expect((await auditEvents()).filter((e) => e.action === "contact.corrected")).toHaveLength(0);
  });

  it("limits: a reason empty or over 1,000 characters; a date in the future or over a year back", async () => {
    const { hm, roleId } = await setup();
    const NOW = new Date("2026-12-15T18:00:00Z");
    const sam = await candidate(hm, roleId, "Sam Rivera");
    const contactId = await logged(hm, sam, "2026-12-14");
    const fields = async (input: Record<string, unknown>) => {
      const result = await correctContact(hm, contactId, { contactedOn: "2026-12-10", isDecision: false, reason: "Fix", ...input }, NOW);
      return result.ok ? null : result.error.fields;
    };
    expect(await fields({ reason: "   " })).toEqual({ reason: REASON_REQUIRED });
    expect(await fields({ reason: "x".repeat(1001) })).toEqual({ reason: REASON_TOO_LONG });
    expect(await fields({ reason: "x".repeat(1000) })).toBeNull();
    expect(await fields({ contactedOn: "2026-12-16" })).toEqual({ contactedOn: FUTURE_CONTACT_DATE });
    expect(await fields({ contactedOn: "2025-12-14" })).toEqual({ contactedOn: OLD_CONTACT_DATE });
    expect((await ownerDb().select().from(loggedContact))[0].contactedOn).toBe("2026-12-10");
  });

  it("E05-REQ-49: another hiring manager (not the logger) and an interviewer are refused, and both refusals recorded", async () => {
    const { hm, hm2, chad, roleId } = await setup();
    const sam = await candidate(hm, roleId, "Sam Rivera");
    const contactId = await logged(hm, sam, "2026-12-14");
    const input = { contactedOn: "2026-12-10", isDecision: true, reason: "Trying" };
    expect(await correctContact(hm2, contactId, input)).toEqual({ ok: false, error: { code: "forbidden", message: NOT_LOGGER_MESSAGE } });
    expect(await correctContact(chad, contactId, input)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect((await ownerDb().select().from(loggedContact))[0]).toMatchObject({ contactedOn: "2026-12-14", isDecision: false });
    expect(await ownerDb().select().from(applicationHistory).where(eq(applicationHistory.kind, "contact_corrected"))).toHaveLength(0);
    const refusals = (await auditEvents()).filter((e) => e.action === "contact.corrected").map((e) => [e.outcome, e.actorUserId, e.recordId, e.details]);
    expect(refusals).toEqual([
      ["refused", hm2.userId, contactId, { permission: "message.send", rule: "not_logger" }],
      ["refused", chad.userId, contactId, { permission: "message.send" }],
    ]);
  });

  it("an archived candidate's contact can't be corrected: refused (rule archived) and recorded, nothing changed", async () => {
    const { hm, roleId } = await setup();
    const sam = await candidate(hm, roleId, "Sam Rivera");
    const contactId = await logged(hm, sam, "2026-12-14");
    expect((await archiveCandidate(hm, sam)).ok).toBe(true);
    expect(await correctContact(hm, contactId, { contactedOn: "2026-12-10", isDecision: true, reason: "Fix" })).toEqual({
      ok: false,
      error: { code: "forbidden", message: "This candidate is archived. Unarchive them to make changes." },
    });
    expect((await ownerDb().select().from(loggedContact))[0]).toMatchObject({ contactedOn: "2026-12-14", isDecision: false, decisionMarkedAt: null });
    expect(await ownerDb().select().from(applicationHistory).where(eq(applicationHistory.kind, "contact_corrected"))).toHaveLength(0);
    const events = (await auditEvents()).filter((e) => e.action === "contact.corrected");
    expect(events.map((e) => [e.outcome, e.details])).toEqual([["refused", { permission: "message.send", rule: "archived" }]]);
  });

  it("an archived candidate's contact can't be logged: refused (rule archived) and recorded, nothing stored", async () => {
    const { hm, roleId } = await setup();
    const sam = await candidate(hm, roleId, "Sam Rivera");
    expect((await archiveCandidate(hm, sam)).ok).toBe(true);
    expect(await logContact(hm, sam, { contactedOn: "2026-12-14", way: "phone", isDecision: false })).toEqual({
      ok: false,
      error: { code: "forbidden", message: "This candidate is archived. Unarchive them to make changes." },
    });
    expect(await ownerDb().select().from(loggedContact)).toHaveLength(0);
    expect(await ownerDb().select().from(applicationHistory).where(eq(applicationHistory.kind, "contact_logged"))).toHaveLength(0);
    const events = (await auditEvents()).filter((e) => e.action === "contact.logged");
    expect(events.map((e) => [e.outcome, e.details])).toEqual([["refused", { permission: "message.send", rule: "archived" }]]);
  });

  it("a contact logged over a year ago can have only its tick changed (its date isn't checked again)", async () => {
    const { hm, roleId } = await setup();
    const NOW = new Date("2026-12-15T18:00:00Z");
    const sam = await candidate(hm, roleId, "Sam Rivera");
    const contactId = uuidv7();
    await ownerDb().insert(loggedContact).values({ id: contactId, applicationId: sam, contactedOn: "2025-10-01", way: "phone", isDecision: false, loggedBy: hm.userId });
    expect(await correctContact(hm, contactId, { contactedOn: "2025-10-01", isDecision: true, reason: "That call gave the decision" }, NOW)).toEqual({ ok: true, data: { changed: true } });
    expect((await ownerDb().select().from(loggedContact))[0]).toMatchObject({ contactedOn: "2025-10-01", isDecision: true });
  });

  it("migration 0028's check: a contact not marked as the decision can't hold a decision_marked_at", async () => {
    const { hm, roleId } = await setup();
    const sam = await candidate(hm, roleId, "Sam Rivera");
    await expect(
      ownerDb().insert(loggedContact).values({ id: uuidv7(), applicationId: sam, contactedOn: "2026-12-14", way: "phone", isDecision: false, decisionMarkedAt: new Date(), loggedBy: hm.userId }),
    ).rejects.toMatchObject({ cause: { constraint: "logged_contact_decision_marked" } });
  });

  it("an unknown contact is not found", async () => {
    const { hm } = await setup();
    expect(await correctContact(hm, uuidv7(), { contactedOn: "2026-12-10", isDecision: false, reason: "Fix" })).toMatchObject({ ok: false, error: { code: "not_found" } });
  });
});
