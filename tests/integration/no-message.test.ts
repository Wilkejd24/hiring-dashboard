// "Don't send anything": saved with the decline or later, and no decision email goes after it.

import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { describe, expect, it } from "vitest";
import {
  ENUMS,
  NOT_MOVING_FORWARD,
  application,
  applicationHistory,
  auditEvents,
  declineApplication,
  getRole,
  input,
  later,
  listContacts,
  message,
  nonIdDetails,
  ownerDb,
  readEmails,
  reopenApplication,
  retryMessage,
  row,
  rows,
  runMessageRelease,
  send,
  sendDecisionBatch,
  sendMessage,
  setUpFile,
  setup,
} from "./message-hold-setup";
import { needsReasons } from "./helpers";

const { chooseNoMessage } = await import("@/data/access/no-message");
const { listDecisionRecipients, logContact } = await import("@/data/access/messages");
const { countTodayForMenu, getToday } = await import("@/data/access/today");
const { CHOSE_NOTHING, SCHEDULED_FIRST, ALREADY_TOLD, NOT_DECLINED } = await import("@/data/comms/no-message");

setUpFile({ email: { refuse: new Set() } });

const NOTHING = { reason: "Private reason words", noMessage: true };
type Setup = Awaited<ReturnType<typeof setup>>;

const app = async (id: string) => (await ownerDb().select().from(application).where(eq(application.id, id)))[0]!;
const history = async () => (await ownerDb().select().from(applicationHistory)).filter((h) => h.kind === "no_message");
const decline = async ({ hm, sam }: Setup, body: Record<string, unknown> = { reason: "Reason" }) => {
  expect(await declineApplication(hm, sam, body)).toMatchObject({ ok: true });
};
const batchOf = async ({ hm, role }: Setup) => {
  const screen = await listDecisionRecipients(hm, role.id);
  if (!screen || screen === "not_ended") return { recipients: [], byChoice: 0 };
  return screen;
};
const batch = (sam: string) => ({
  outcome: "declined",
  templateId: NOT_MOVING_FORWARD.id,
  subject: "Your application",
  body: "Hi {first name}",
  recipients: [{ applicationId: sam, messageId: uuidv7() }],
});
const notToldEverywhere = async (s: Setup) => {
  expect((await needsReasons(s.hm)).map((r) => r.key)).not.toContain("not_told");
  const today = await getToday(s.hm);
  expect(today.waiting.flatMap((r) => r.lines.map((l) => l.kind))).not.toContain("not_told");
  expect(await countTodayForMenu(s.hm)).toBe(today.today.length + today.waiting.length + today.newByRole.length);
  expect((await batchOf(s)).recipients).toHaveLength(0);
};

describe("declining with nothing sent", () => {
  it("saves the choice with the decline, writes no message, and asks nobody to tell them", async () => {
    const s = await setup();
    await decline(s, NOTHING);
    const saved = await app(s.sam);
    expect(saved).toMatchObject({ outcome: "declined", outcomeReason: "Private reason words", noMessageBy: s.hm.userId });
    expect(saved.noMessageAt!.getTime()).toBeGreaterThanOrEqual(saved.decidedAt!.getTime());
    expect(await rows()).toHaveLength(0);
    expect(await history()).toMatchObject([{ applicationId: s.sam, actorUserId: s.hm.userId, reason: null }]);
    const event = (await auditEvents()).find((e) => e.action === "application.declined")!;
    expect(event.details).toMatchObject({ noMessage: true });
    expect(nonIdDetails(event.details as Record<string, unknown>, ENUMS)).toEqual([]);
    await notToldEverywhere(s);
    expect((await getRole(s.hm, s.role.id))!.decisionReadout ?? null).toBeNull();
    expect((await listContacts(s.hm, s.sam)).noMessage).toMatchObject({ byName: "Quincy Holt", onItsWay: false });
    expect((await listContacts(s.hm, s.sam)).decisionTold).toBe(false);
  });

  it("is refused for someone who may not decline, and nothing is saved", async () => {
    const s = await setup();
    expect(await declineApplication(s.chad, s.sam, NOTHING)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await app(s.sam)).toMatchObject({ outcome: null, noMessageAt: null });
    await decline(s);
    expect(await chooseNoMessage(s.chad, s.sam)).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect((await app(s.sam)).noMessageAt).toBeNull();
    expect((await auditEvents()).filter((e) => e.action === "application.no_message").map((e) => e.outcome)).toEqual(["refused"]);
  });

  it("is refused, decline and all, while a decision message is scheduled", async () => {
    const s = await setup();
    await send(s.hm, s.sam, "decision");
    expect(await declineApplication(s.hm, s.sam, NOTHING)).toMatchObject({ ok: false, error: { message: SCHEDULED_FIRST } });
    expect(await app(s.sam)).toMatchObject({ outcome: null, noMessageAt: null });
    expect(await history()).toHaveLength(0);
  });
});

describe("someone already declined and not told", () => {
  it("can be chosen to be sent nothing, once, and leaves every list", async () => {
    const s = await setup();
    await decline(s);
    expect((await needsReasons(s.hm)).map((r) => r.key)).toContain("not_told");
    expect((await batchOf(s)).recipients).toHaveLength(1);
    expect(await chooseNoMessage(s.hm, s.sam)).toMatchObject({ ok: true });
    expect(await chooseNoMessage(s.hm, s.sam)).toMatchObject({ ok: true });
    expect(await history()).toHaveLength(1);
    const events = (await auditEvents()).filter((e) => e.action === "application.no_message");
    expect(events).toHaveLength(1);
    expect(nonIdDetails(events[0]!.details as Record<string, unknown>, ENUMS)).toEqual([]);
    await notToldEverywhere(s);
  });

  it("is refused for someone told, someone not declined, and while a message is scheduled", async () => {
    const s = await setup();
    expect(await chooseNoMessage(s.hm, s.sam)).toMatchObject({ ok: false, error: { message: NOT_DECLINED } });
    await decline(s);
    const { messageId } = await send(s.hm, s.sam, "decision");
    expect(await chooseNoMessage(s.hm, s.sam)).toMatchObject({ ok: false, error: { message: SCHEDULED_FIRST } });
    await runMessageRelease(later());
    expect((await row(messageId)).status).toBe("sent");
    expect(await chooseNoMessage(s.hm, s.sam)).toMatchObject({ ok: false, error: { message: ALREADY_TOLD } });
    expect((await app(s.sam)).noMessageAt).toBeNull();
  });

  it("is skipped by a batch page loaded before the choice", async () => {
    const s = await setup();
    await decline(s);
    const loaded = batch(s.sam);
    await chooseNoMessage(s.hm, s.sam);
    const sent = await sendDecisionBatch(s.hm, s.role.id, loaded, { intervalMs: 0 });
    expect(sent.ok && sent.data.results.map((r) => r.result)).toEqual(["by_choice"]);
    await runMessageRelease(later());
    expect(await rows()).toHaveLength(0);
    expect(await readEmails()).toHaveLength(0);
  });

  it("leaves the readout's two numbers and is counted by choice", async () => {
    const s = await setup();
    await decline(s);
    await ownerDb().execute(`update "role" set status = 'filled', attachment_count = 0`);
    expect((await getRole(s.hm, s.role.id))!.decisionReadout).toEqual({ decided: 1, told: 0, toldWithin: 0, waiting: 1 });
    await chooseNoMessage(s.hm, s.sam);
    expect((await getRole(s.hm, s.role.id))!.decisionReadout).toEqual({ decided: 0, told: 0, toldWithin: 0, waiting: 0, byChoice: 1 });
    expect(await batchOf(s)).toMatchObject({ recipients: [], byChoice: 1 });
  });
});

describe("after the choice", () => {
  it("refuses a decision message from a screen that did not know of it; an update still goes", async () => {
    const s = await setup();
    await decline(s, NOTHING);
    expect(await sendMessage(s.hm, s.sam, input("decision"))).toMatchObject({ ok: false, error: { message: CHOSE_NOTHING } });
    expect(await rows()).toHaveLength(0);
    expect(await sendMessage(s.hm, s.sam, input("update"))).toMatchObject({ ok: true });
  });

  it("sends a message after all, and then they count as told", async () => {
    const s = await setup();
    await decline(s, NOTHING);
    expect(await sendMessage(s.hm, s.sam, { ...input("decision"), afterAll: true })).toMatchObject({ ok: true, data: { status: "scheduled" } });
    expect((await listContacts(s.hm, s.sam)).noMessage).toMatchObject({ onItsWay: true });
    await runMessageRelease(later());
    expect(await readEmails()).toHaveLength(1);
    expect(await listContacts(s.hm, s.sam)).toMatchObject({ decisionTold: true, noMessage: null });
  });

  it("counts a logged decision as told", async () => {
    const s = await setup();
    await decline(s, NOTHING);
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date());
    expect(await logContact(s.hm, s.sam, { contactedOn: today, way: "phone", note: "", isDecision: true })).toMatchObject({ ok: true });
    expect(await listContacts(s.hm, s.sam)).toMatchObject({ decisionTold: true, noMessage: null });
  });

  it("cancels a held message written before the choice, at release", async () => {
    const s = await setup();
    await decline(s);
    const { messageId } = await send(s.hm, s.sam, "decision");
    // The choice is refused while one is scheduled, so it is written straight to the row: release checks again.
    await ownerDb().update(application).set({ noMessageAt: new Date(), noMessageBy: s.hm.userId }).where(eq(application.id, s.sam));
    await runMessageRelease(later());
    expect(await row(messageId)).toMatchObject({ status: "cancelled", cancelReason: "no_message_chosen" });
    expect(await readEmails()).toHaveLength(0);
  });

  it("refuses Retry on a message that failed before the choice", async () => {
    const s = await setup();
    await decline(s);
    const id = uuidv7();
    const at = new Date();
    await ownerDb().insert(message).values({ id, applicationId: s.sam, kind: "decision", toEmail: "sam@example.org", subject: "Hi", body: "Hi", status: "failed", failure: "refused", idempotencyKey: id, createdAt: at, updatedAt: at });
    await chooseNoMessage(s.hm, s.sam);
    expect(await retryMessage(s.hm, id)).toMatchObject({ ok: false, error: { message: CHOSE_NOTHING } });
    expect(await readEmails()).toHaveLength(0);
  });

  it("is cleared by reopening, and a new decline asks again", async () => {
    const s = await setup();
    await decline(s, NOTHING);
    expect(await reopenApplication(s.hm, s.sam, { reason: "Mistake" })).toMatchObject({ ok: true });
    expect(await app(s.sam)).toMatchObject({ noMessageAt: null, noMessageBy: null });
    await decline(s);
    expect((await needsReasons(s.hm)).map((r) => r.key)).toContain("not_told");
    expect((await listContacts(s.hm, s.sam)).noMessage).toBeNull();
  });
});
