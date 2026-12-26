// Correcting a logged contact.

import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { describe, expect, it, vi } from "vitest";
import {
  archiveCandidate,
  getApplication,
  correctContact,
  listContacts,
  logContact,
  declineApplication,
  getRole,
  NOT_LOGGER_MESSAGE,
  REASON_REQUIRED,
  REASON_TOO_LONG,
  FUTURE_CONTACT_DATE,
  OLD_CONTACT_DATE,
  loggedContact,

  application,
  applicationHistory,
  auditEvents,
  nonIdDetails,
  ownerDb,
  DAY,
  type Actor,
  setup,
  candidate,
  fill,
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
