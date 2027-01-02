// "Message failed" in Needs you: what puts it there, and each way it clears.

import { eq, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { beforeEach, describe, expect, it, vi } from "vitest";

const email = vi.hoisted(() => ({ fail: null as null | "refused" | "unreachable" }));

vi.mock("@/data/platform/email", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/data/platform/email")>();
  return {
    ...real,
    sendEmail: vi.fn(async (message: Parameters<typeof real.sendEmail>[0]) => {
      if (email.fail === "refused") throw new real.EmailRefusedError("validation_error");
      if (email.fail) throw new Error("down");
      return real.sendEmail(message);
    }),
  };
});

const { APPLICATION_UPDATE, COMMS_ACTOR, clearEmails, message, ownerDb, getDb, queueSystemMessageTx, resetDatabase, retryMessage, sendMessage, setup } = await import("./messages-setup");
const { archiveCandidate } = await import("@/data/access/candidates");
const { logContact } = await import("@/data/access/messages");
const { chooseNoMessage } = await import("@/data/access/no-message");
const { declineApplication, reopenApplication } = await import("@/data/access/moves");
const { getRole } = await import("@/data/access/roles");
const { getToday } = await import("@/data/access/today");
const { churchDate } = await import("@/data/comms/model");

type Setup = Awaited<ReturnType<typeof setup>>;

beforeEach(async () => {
  email.fail = null;
  await resetDatabase();
  await clearEmails();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

async function send(s: Setup, kind: "update" | "decision" = "update") {
  const result = await sendMessage(s.hm, s.sam, { messageId: uuidv7(), templateId: kind === "update" ? APPLICATION_UPDATE : null, kind, subject: "Hello", body: "Hi Sam" });
  if (!result.ok) throw new Error(result.error.message);
  return result.data.messageId;
}

async function sendFailing(s: Setup, kind: "update" | "decision" = "update") {
  email.fail = "refused";
  const id = await send(s, kind);
  email.fail = null;
  return id;
}

/** An automatic message (an acknowledgment), with a private link in it when `link`. */
async function automatic(s: Setup, link = false) {
  const queued = await getDb().transaction((tx) =>
    queueSystemMessageTx(tx, COMMS_ACTOR, {
      applicationId: s.sam,
      kind: "acknowledgment",
      subject: "Thanks",
      body: "Hi https://example.org/x",
      redact: link ? ["https://example.org/x"] : [],
    }),
  );
  await queued!.send();
  return queued!.messageId;
}

const shown = async (s: Setup) => ((await getRole(s.hm, s.role.id))!.needsYou[s.sam] ?? []).some((r) => r.key === "message_failed");

const log = (s: Setup, decision = false) => logContact(s.hm, s.sam, { contactedOn: churchDate(new Date()), way: "phone", isDecision: decision });

const decline = (s: Setup) => declineApplication(s.hm, s.sam, { reason: "Not a fit" });

describe("'Message failed' in Needs you", () => {
  it("shows a Failed message on the role and on Today, and a retry that goes out clears it", async () => {
    const s = await setup();
    const id = await sendFailing(s);
    expect((await getRole(s.hm, s.role.id))!.needsYou[s.sam]).toContainEqual({ key: "message_failed", label: "Message failed", action: "activity" });
    const lines = (await getToday(s.hm)).waiting.flatMap((r) => r.lines);
    expect(lines.map((l) => l.kind)).toContain("message_failed");
    expect(await retryMessage(s.hm, id)).toMatchObject({ data: { status: "sent" } });
    expect(await shown(s)).toBe(false);
  });

  it("shows a message Sending for 10 minutes or more, not a fresh one", async () => {
    const s = await setup();
    const id = await sendFailing(s);
    await ownerDb().update(message).set({ status: "sending", failure: null, updatedAt: new Date() }).where(eq(message.id, id));
    expect(await shown(s)).toBe(false);
    await ownerDb().execute(sql`UPDATE message SET updated_at = now() - interval '11 minutes' WHERE id = ${id}`);
    expect(await shown(s)).toBe(true);
  });

  it("covers automatic messages, and a newer one of the same kind clears it", async () => {
    const s = await setup();
    email.fail = "refused";
    await automatic(s);
    email.fail = null;
    expect(await shown(s)).toBe(true);
    await automatic(s);
    expect(await shown(s)).toBe(false);
  });

  it("a newer message of another kind does not clear one that can be retried", async () => {
    const s = await setup();
    await sendFailing(s);
    await automatic(s);
    expect(await shown(s)).toBe(true);
    await send(s);
    expect(await shown(s)).toBe(false);
  });

  it("a newer message that bounced clears nothing", async () => {
    const s = await setup();
    await sendFailing(s);
    const id = await send(s);
    await ownerDb().update(message).set({ delivery: "bounced", deliveryAt: new Date() }).where(eq(message.id, id));
    expect(await shown(s)).toBe(true);
  });

  it.each(["a refused automatic one", "one refused again on retry"])("%s clears with a logged contact", async (which) => {
    const s = await setup();
    if (which === "a refused automatic one") {
      email.fail = "refused";
      await automatic(s);
    } else {
      const id = await sendFailing(s);
      email.fail = "refused";
      await retryMessage(s.hm, id);
    }
    email.fail = null;
    expect(await shown(s)).toBe(true);
    await log(s);
    expect(await shown(s)).toBe(false);
  });

  it("one that held a private link clears with a later message a person sends", async () => {
    const s = await setup();
    email.fail = "refused";
    await automatic(s, true);
    email.fail = null;
    expect(await shown(s)).toBe(true);
    await send(s);
    expect(await shown(s)).toBe(false);
  });

  it("one that held a private link clears with a logged contact; one that can be retried does not", async () => {
    const s = await setup();
    await sendFailing(s);
    await log(s);
    expect(await shown(s)).toBe(true);
    await resetDatabase();
    const t = await setup();
    email.fail = "refused";
    await automatic(t, true);
    await log(t);
    expect(await shown(t)).toBe(false);
  });

  it.each([
    ["told another way", async (s: Setup) => void (await log(s, true))],
    ["reopened", async (s: Setup) => void (await reopenApplication(s.hm, s.sam, { reason: "Again" }))],
    [
      "decided again",
      async (s: Setup) => {
        await reopenApplication(s.hm, s.sam, { reason: "Again" });
        await decline(s);
      },
    ],
    ["nothing chosen to be sent", async (s: Setup) => void (await chooseNoMessage(s.hm, s.sam))],
  ])("a failed decision message stays after the decline and clears once %s", async (_name, clear) => {
    const s = await setup();
    await decline(s);
    await sendFailing(s, "decision");
    expect(await shown(s)).toBe(true);
    await clear(s);
    expect(await shown(s)).toBe(false);
  });

  it("never lists an archived person", async () => {
    const s = await setup();
    await sendFailing(s);
    await archiveCandidate(s.hm, s.sam);
    expect(await shown(s)).toBe(false);
    expect((await getToday(s.hm)).waiting).toEqual([]);
  });
});
