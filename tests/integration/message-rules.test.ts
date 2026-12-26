// What counts as contact and as told.

import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { describe, expect, it, vi } from "vitest";
import { HIRE_START } from "./onboarding-helpers";
import {
  listContacts,
  logContact,
  sendDecisionBatch,
  declineApplication,
  recordHire,
  reopenApplication,
  getRole,
  listRoles,
  loggedContact,

  application,
  ownerDb,
  WELCOME_ABOARD,
  DAY,
  fast,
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
