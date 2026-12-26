// Business days, the told count and who may send a batch.

import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import {
  listDecisionRecipients,
  sendDecisionBatch,
  getRole,
  withinBusinessDays,
  message,
  role,
  auditEvents,
  ownerDb,
  ZONE,
  FRI,
  setup,
  decided,
  addMessage,
  logDecision,
  fill,
  batch,
  fast,
  screenOf,
  suiteHooks,
} from "./decisions-setup";

/**
 * Story 5.4 (E05-REQ-32..40, OKR-2, AD-29, INV-9): the decision readout, the
 * Send decision messages batch and its per-recipient results. Email goes to
 * the capture transport; refusals come from a mocked `sendEmail` for chosen
 * addresses. Tests never reach Resend.
 */

const email = vi.hoisted(() => ({ refuse: new Set<string>(), starts: [] as { to: string; at: number }[] }));

vi.mock("@/data/platform/email", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/data/platform/email")>();
  return {
    ...real,
    sendEmail: vi.fn(async (message: Parameters<typeof real.sendEmail>[0]) => {
      email.starts.push({ to: message.to, at: Date.now() });
      if (email.refuse.has(message.to)) throw new real.EmailRefusedError("validation_error");
      return real.sendEmail(message);
    }),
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

describe("withinBusinessDays (AD-29)", () => {
  it("decided Friday 4 PM: told next Friday 9 AM is within 5; the Monday after next is not", () => {
    expect(withinBusinessDays(FRI, new Date("2026-12-18T15:00:00Z"), 5, ZONE)).toBe(true);
    expect(withinBusinessDays(FRI, new Date("2026-12-21T15:00:00Z"), 5, ZONE)).toBe(false);
    // The end of the 5th business day, in Chicago (11:30 PM Friday is Saturday in UTC).
    expect(withinBusinessDays(FRI, new Date("2026-12-19T05:30:00Z"), 5, ZONE)).toBe(true);
    expect(withinBusinessDays(FRI, "2026-12-18", 5, ZONE)).toBe(true);
    expect(withinBusinessDays(FRI, "2026-12-21", 5, ZONE)).toBe(false);
  });

  it("the same day, and a time before the decision, are within; weekends don't count", () => {
    expect(withinBusinessDays(FRI, FRI, 5, ZONE)).toBe(true);
    expect(withinBusinessDays(FRI, "2026-12-01", 5, ZONE)).toBe(true);
    // Decided Saturday Dec 12: Friday Dec 18 is the 5th business day.
    const sat = new Date("2026-12-12T18:00:00Z");
    expect(withinBusinessDays(sat, "2026-12-18", 5, ZONE)).toBe(true);
    expect(withinBusinessDays(sat, "2026-12-21", 5, ZONE)).toBe(false);
    expect(withinBusinessDays(FRI, "2026-12-14", 1, ZONE)).toBe(true);
    expect(withinBusinessDays(FRI, "2026-12-15", 1, ZONE)).toBe(false);
  });

  it("counts calendar dates across the spring DST change (Chicago, March 14, 2027)", () => {
    // Friday Mar 12, 2027, 4:00 PM CST; the next Friday is in CDT (UTC−5).
    const fri = new Date("2027-03-12T22:00:00Z");
    expect(withinBusinessDays(fri, new Date("2027-03-19T14:00:00Z"), 5, ZONE)).toBe(true);
    expect(withinBusinessDays(fri, new Date("2027-03-20T04:30:00Z"), 5, ZONE)).toBe(true); // 11:30 PM CDT Friday
    expect(withinBusinessDays(fri, new Date("2027-03-22T14:00:00Z"), 5, ZONE)).toBe(false);
    // 11:30 PM CST Friday is Saturday in UTC: still decided Friday.
    expect(withinBusinessDays(new Date("2027-03-13T05:30:00Z"), "2027-03-19", 5, ZONE)).toBe(true);
    expect(withinBusinessDays(new Date("2027-03-13T05:30:00Z"), "2027-03-22", 5, ZONE)).toBe(false);
  });
});

describe("close the loop", () => {
  suiteHooks({ email, history });

  it("OKR-2, E05-REQ-32, 33: 'Decision messages: 2 of 4 told · 2 within 5 business days'; Withdrew left out", async () => {
    const { hm, roleId } = await setup();
    const ana = await decided(hm, roleId, "Ana Lopez", "declined");
    const ben = await decided(hm, roleId, "Ben Ortiz", "declined");
    const cal = await decided(hm, roleId, "Cal Price", "declined");
    const dee = await decided(hm, roleId, "Dee Hire", "hired");
    await decided(hm, roleId, "Eve Withdrew", "withdrew");
    // Ana: a Sent decision 2 business days later (Tuesday). Ben: a logged decision on Monday.
    await addMessage(ana, "decision", "sent", new Date("2026-12-15T15:00:00Z"));
    await logDecision(ben, hm.userId, "2026-12-14");
    // Not told: an update (not a decision), a Failed decision (E05-REQ-31), a logged contact not marked as the decision.
    await addMessage(cal, "update", "sent", new Date("2026-12-14T15:00:00Z"));
    await addMessage(dee, "decision", "failed", new Date("2026-12-14T15:00:00Z"));
    await logDecision(cal, hm.userId, "2026-12-14", false);

    expect((await getRole(hm, roleId))!.decisionReadout).toBeNull();
    await fill(roleId);
    expect((await getRole(hm, roleId))!.decisionReadout).toEqual({ decided: 4, told: 2, toldWithin: 2, waiting: 2 });

    const screen = await screenOf(hm, roleId);
    expect(screen.recipients.map((r) => [r.personName, r.outcome])).toEqual([
      ["Cal Price", "declined"],
      ["Dee Hire", "hired"],
    ]);
    expect(screen.templates.map((t) => t.name)).toEqual(["Not moving forward", "Position filled", "Welcome aboard"]);
  });

  it("OKR-2: the readout shows on a Closed role too", async () => {
    const { hm, roleId } = await setup();
    const ana = await decided(hm, roleId, "Ana Lopez", "declined");
    await decided(hm, roleId, "Ben Ortiz", "declined");
    await addMessage(ana, "decision", "sent", new Date("2026-12-14T15:00:00Z"));
    await ownerDb().update(role).set({ status: "closed", attachmentCount: 0 }).where(eq(role.id, roleId));
    expect((await getRole(hm, roleId))!.decisionReadout).toEqual({ decided: 2, told: 1, toldWithin: 1, waiting: 1 });
    expect((await screenOf(hm, roleId)).recipients).toHaveLength(1);
  });

  it("AD-29: told after 5 business days counts as told, not within; a logged decision before the outcome counts as within", async () => {
    const { hm, roleId } = await setup();
    const late = await decided(hm, roleId, "Lou Late", "declined");
    const early = await decided(hm, roleId, "Ed Early", "declined");
    // Lou: logged the Monday after next, then a Sent decision even later: the earlier one counts.
    await logDecision(late, hm.userId, "2026-12-21");
    await addMessage(late, "decision", "sent", new Date("2026-12-28T15:00:00Z"));
    await logDecision(early, hm.userId, "2026-12-01");
    await fill(roleId);
    expect((await getRole(hm, roleId))!.decisionReadout).toEqual({ decided: 2, told: 2, toldWithin: 1, waiting: 0 });
  });

  it("E07-REQ-87 (was D5): an Open role's batch opens once anyone needs a decision message, and stays refused before that", async () => {
    const { hm, roleId } = await setup();
    // Nobody decided yet: refused, nothing recorded.
    expect(await listDecisionRecipients(hm, roleId)).toBe("not_ended");
    expect((await auditEvents()).filter((e) => e.action.startsWith("message.batch"))).toHaveLength(0);
    // One declined and not told: the Open role's batch lists them and sends.
    const a = await decided(hm, roleId, "Ana Lopez", "declined");
    const screen = await listDecisionRecipients(hm, roleId);
    expect(screen).not.toBe("not_ended");
    expect(screen).toMatchObject({ recipients: [{ applicationId: a, personName: "Ana Lopez" }] });
    expect(await sendDecisionBatch(hm, roleId, batch([{ applicationId: a }]), fast)).toMatchObject({ ok: true });
    expect(await ownerDb().select().from(message)).toHaveLength(1);
  });

  it("E05-REQ-40: an interviewer can't open the batch or send one; both refusals are recorded", async () => {
    const { hm, chad, roleId } = await setup();
    const a = await decided(hm, roleId, "Ana Lopez", "declined");
    await fill(roleId);
    await expect(listDecisionRecipients(chad, roleId)).rejects.toMatchObject({ code: "forbidden" });
    expect(await sendDecisionBatch(chad, roleId, batch([{ applicationId: a }]), fast)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await ownerDb().select().from(message)).toHaveLength(0);
    const refusals = (await auditEvents()).filter((e) => e.outcome === "refused").map((e) => [e.action, e.actorUserId, e.recordId, e.details]);
    expect(refusals).toEqual([
      ["message.batch_opened", chad.userId, roleId, { permission: "message.send" }],
      ["message.batch_sent", chad.userId, roleId, { permission: "message.send" }],
    ]);
    // The interviewer still sees the readout on the role page.
    expect((await getRole(chad, roleId))!.decisionReadout).toEqual({ decided: 1, told: 0, toldWithin: 0, waiting: 1 });
  });

  it("opening the batch screen records message.batch_opened with the count", async () => {
    const { hm, roleId } = await setup();
    await decided(hm, roleId, "Ana Lopez", "declined");
    await fill(roleId);
    await listDecisionRecipients(hm, roleId);
    const [event] = (await auditEvents()).filter((e) => e.action === "message.batch_opened");
    expect(event).toMatchObject({ outcome: "allowed", recordType: "role", recordId: roleId, details: { count: 1 } });
  });
});
