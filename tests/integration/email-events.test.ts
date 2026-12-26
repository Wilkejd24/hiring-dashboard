import { createHmac, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { beforeEach, describe, expect, it } from "vitest";
import { POST } from "@/app/internal/email-events/route";
import { recordEmailEvent } from "@/data/access/email-events";
import { listContacts, listMessages, sendMessage } from "@/data/access/messages";
import { declineApplication } from "@/data/access/moves";
import { getRole } from "@/data/access/roles";
import { parseDeliveryEvent } from "@/data/comms/delivery";
import { message } from "@/data/comms/schema";
import { STARTER_TEMPLATES } from "@/data/comms/starter-templates";
import { actorFor, addCandidateOk, addUser, auditEvents, nonIdDetails, openRole, ownerDb, resetDatabase } from "./helpers";

/**
 * Story 9.5 (E09-REQ-18..22, 26, INV-5, INV-9): the email service's signed delivery events. Events are signed here
 * the way the service signs them (HMAC-SHA256 over `id.timestamp.body` with a base64 `whsec_` secret).
 */

const KEY = randomBytes(24);
const SECRET = `whsec_${KEY.toString("base64")}`;
const ENUMS = new Set(["update", "decision", "delivered", "bounced", "complained", "system", "comms", "sent"]);

function sign(body: string, opts: { id?: string; timestamp?: number; key?: Buffer } = {}) {
  const id = opts.id ?? `msg_${uuidv7()}`;
  const timestamp = String(opts.timestamp ?? Math.floor(Date.now() / 1000));
  const signature = createHmac("sha256", opts.key ?? KEY).update(`${id}.${timestamp}.${body}`).digest("base64");
  return new Headers({ "webhook-id": id, "webhook-timestamp": timestamp, "webhook-signature": `v1,${signature}` });
}

const eventBody = (type: string, emailId: string, extra: Record<string, unknown> = {}, ageMs = 1000) =>
  JSON.stringify({ type, created_at: new Date(Date.now() - ageMs).toISOString(), data: { email_id: emailId, ...extra } });

async function setup() {
  const hm = actorFor(await addUser({ email: "justin@example.org", name: "Justin Wilke", appRole: "hiring_manager" }));
  const chad = actorFor(await addUser({ email: "chad@example.org", name: "Chad Interviewer", appRole: "interviewer" }));
  const role = await openRole(hm, "Youth Pastor");
  const sam = await addCandidateOk(hm, role.id, { name: "Sam Rivera", email: "sam@example.org" });
  return { hm, chad, role, sam };
}

async function sendOne(hm: ReturnType<typeof actorFor>, applicationId: string, kind: "update" | "decision" = "update") {
  const result = await sendMessage(hm, applicationId, {
    messageId: uuidv7(),
    templateId: kind === "update" ? STARTER_TEMPLATES[0].id : null,
    kind,
    subject: "About your application",
    body: "Hi Sam,\n\nThanks for applying.\n\nJustin",
  });
  if (!result.ok || result.data.status !== "sent") throw new Error(`send failed: ${JSON.stringify(result)}`);
  const [row] = await ownerDb().select().from(message).where(eq(message.id, result.data.messageId));
  return { messageId: row.id, emailId: row.providerId! };
}

const rowOf = async (id: string) => (await ownerDb().select().from(message).where(eq(message.id, id)))[0];
const deliveryEvents = async () => (await auditEvents()).filter((e) => e.action === "message.delivery_recorded");

beforeEach(resetDatabase);

describe("E09-REQ-18: the webhook refuses what isn't signed", () => {
  it("an unsigned, wrongly signed, stale or unconfigured request gets 401 and stores nothing", async () => {
    const { hm, sam } = await setup();
    const { messageId, emailId } = await sendOne(hm, sam);
    const body = eventBody("email.bounced", emailId);
    const before = (await auditEvents()).length;
    expect(await recordEmailEvent(new Headers(), body, new Date(), SECRET)).toEqual({ status: 401, recorded: false });
    expect((await recordEmailEvent(sign(body, { key: randomBytes(24) }), body, new Date(), SECRET)).status).toBe(401);
    expect((await recordEmailEvent(sign(body), body + " ", new Date(), SECRET)).status).toBe(401);
    expect((await recordEmailEvent(sign(body, { timestamp: Math.floor(Date.now() / 1000) - 3600 }), body, new Date(), SECRET)).status).toBe(401);
    expect((await recordEmailEvent(sign(body, { timestamp: Math.floor(Date.now() / 1000) + 3600 }), body, new Date(), SECRET)).status).toBe(401);
    expect((await recordEmailEvent(sign(body), body, new Date(), undefined)).status).toBe(401);
    expect((await recordEmailEvent(sign(body), body, new Date(), "")).status).toBe(401);
    expect((await rowOf(messageId)).delivery).toBeNull();
    expect((await auditEvents()).length).toBe(before);
  });

  it("the route answers 401 to an unsigned request, 404 to GET, and accepts a signed one", async () => {
    const { hm, sam } = await setup();
    const { messageId, emailId } = await sendOne(hm, sam);
    process.env.EMAIL_WEBHOOK_SECRET = SECRET;
    try {
      const body = eventBody("email.bounced", emailId);
      expect((await POST(new Request("http://localhost/internal/email-events", { method: "POST", body }))).status).toBe(401);
      expect((await rowOf(messageId)).delivery).toBeNull();
      const headers = sign(body);
      expect((await POST(new Request("http://localhost/internal/email-events", { method: "POST", body, headers }))).status).toBe(200);
      expect((await rowOf(messageId)).delivery).toBe("bounced");
      const { GET } = await import("@/app/internal/email-events/route");
      expect((await GET()).status).toBe(404);
    } finally {
      delete process.env.EMAIL_WEBHOOK_SECRET;
    }
  });

  it("accepts either header spelling, and a signature list where one entry is valid", async () => {
    const { hm, sam } = await setup();
    const { messageId, emailId } = await sendOne(hm, sam);
    const body = eventBody("email.delivered", emailId);
    const signed = sign(body);
    const headers = new Headers({
      "svix-id": signed.get("webhook-id")!,
      "svix-timestamp": signed.get("webhook-timestamp")!,
      "svix-signature": `v1,AAAA ${signed.get("webhook-signature")!}`,
    });
    expect(await recordEmailEvent(headers, body, new Date(), SECRET)).toEqual({ status: 200, recorded: true });
    expect((await rowOf(messageId)).delivery).toBe("delivered");
  });
});

describe("E09-REQ-19, 20: delivered, bounced, complained", () => {
  it("records each with its time; the profile's message carries it", async () => {
    const { hm, sam } = await setup();
    const a = await sendOne(hm, sam);
    const b = await sendOne(hm, sam);
    const c = await sendOne(hm, sam);
    for (const [type, m] of [["email.delivered", a], ["email.bounced", b], ["email.complained", c]] as const) {
      const body = eventBody(type, m.emailId);
      expect(await recordEmailEvent(sign(body), body, new Date(), SECRET)).toEqual({ status: 200, recorded: true });
    }
    const listed = await listMessages(hm, sam);
    const by = (id: string) => listed.find((m) => m.id === id)!;
    expect(by(a.messageId)).toMatchObject({ status: "sent", delivery: "delivered" });
    expect(by(b.messageId)).toMatchObject({ status: "sent", delivery: "bounced" });
    expect(by(c.messageId)).toMatchObject({ status: "sent", delivery: "complained" });
    expect(by(b.messageId).deliveryAt).toBeInstanceOf(Date);
  });

  it("a repeated event changes nothing and records one event; a bounce is not undone by a later delivered notice", async () => {
    const { hm, sam } = await setup();
    const { messageId, emailId } = await sendOne(hm, sam);
    const bounced = eventBody("email.bounced", emailId);
    expect((await recordEmailEvent(sign(bounced), bounced, new Date(), SECRET)).recorded).toBe(true);
    const first = (await rowOf(messageId)).deliveryAt;
    expect((await recordEmailEvent(sign(bounced), bounced, new Date(), SECRET)).recorded).toBe(false);
    const delivered = eventBody("email.delivered", emailId);
    expect((await recordEmailEvent(sign(delivered), delivered, new Date(), SECRET)).recorded).toBe(false);
    expect(await rowOf(messageId)).toMatchObject({ delivery: "bounced", deliveryAt: first });
    expect(await deliveryEvents()).toHaveLength(1);
  });

  it("events the dashboard doesn't record, and emails it doesn't know, answer 200 and change nothing", async () => {
    const { hm, sam } = await setup();
    const { messageId, emailId } = await sendOne(hm, sam);
    for (const body of [eventBody("email.opened", emailId), eventBody("email.sent", emailId), eventBody("email.bounced", "unknown-id", {}, 10 * 60_000), "not json", "[]", JSON.stringify({ type: "email.bounced", data: {} })]) {
      expect(await recordEmailEvent(sign(body), body, new Date(), SECRET)).toEqual({ status: 200, recorded: false });
    }
    expect((await rowOf(messageId)).delivery).toBeNull();
    expect(await deliveryEvents()).toHaveLength(0);
  });

  it("a fresh event for an id no message has yet is answered 503 so the service tries again; once the message settles it records", async () => {
    const { hm, sam } = await setup();
    const early = "em_not_settled_yet";
    const body = eventBody("email.bounced", early);
    expect(await recordEmailEvent(sign(body), body, new Date(), SECRET)).toEqual({ status: 503, recorded: false });
    const { messageId } = await sendOne(hm, sam);
    await ownerDb().update(message).set({ providerId: early }).where(eq(message.id, messageId));
    expect(await recordEmailEvent(sign(body), body, new Date(), SECRET)).toEqual({ status: 200, recorded: true });
    expect((await rowOf(messageId)).delivery).toBe("bounced");
    // A message that exists but already has a stronger report is a plain 200, not a retry.
    const delivered = eventBody("email.delivered", early);
    expect(await recordEmailEvent(sign(delivered), delivered, new Date(), SECRET)).toEqual({ status: 200, recorded: false });
  });

  it("verifies the bytes as sent, and refuses a signature header that tries many guesses or a huge body", async () => {
    const { hm, sam } = await setup();
    const { messageId, emailId } = await sendOne(hm, sam);
    const body = eventBody("email.bounced", emailId);
    const bytes = new TextEncoder().encode(body);
    expect(await recordEmailEvent(sign(body), bytes, new Date(), SECRET)).toEqual({ status: 200, recorded: true });
    expect((await rowOf(messageId)).delivery).toBe("bounced");
    const headers = sign(body);
    headers.set("webhook-signature", `${"v1,AAAA ".repeat(200)}${headers.get("webhook-signature")}`);
    expect((await recordEmailEvent(headers, body, new Date(), SECRET)).status).toBe(401);
    expect((await recordEmailEvent(sign("x".repeat(70_000)), "x".repeat(70_000), new Date(), SECRET)).status).toBe(413);
  });

  it("an event on a message that isn't Sent (Failed) is ignored", async () => {
    const { hm, sam } = await setup();
    const { messageId, emailId } = await sendOne(hm, sam);
    await ownerDb().update(message).set({ status: "failed", failure: "refused", sentAt: null }).where(eq(message.id, messageId));
    const body = eventBody("email.bounced", emailId);
    expect((await recordEmailEvent(sign(body), body, new Date(), SECRET)).recorded).toBe(false);
  });
});

describe("E09-REQ-22, 26, INV-9: only id, kind and time are kept", () => {
  it("an event full of other fields leaves the message text and address as they were and logs ids and enums only", async () => {
    const { hm, sam } = await setup();
    const { messageId, emailId } = await sendOne(hm, sam);
    const before = await rowOf(messageId);
    const body = eventBody("email.bounced", emailId, {
      to: ["secret.address@example.org"],
      subject: "A private subject",
      from: "Hiring <test@example.org>",
      bounce: { message: "mailbox full for secret.address@example.org", type: "Permanent" },
    });
    expect((await recordEmailEvent(sign(body), body, new Date(), SECRET)).recorded).toBe(true);
    const after = await rowOf(messageId);
    expect({ ...after, delivery: null, deliveryAt: null }).toEqual({ ...before, delivery: null, deliveryAt: null });
    const [event] = await deliveryEvents();
    expect(event).toMatchObject({ actorUserId: null, outcome: "allowed", recordType: "message", recordId: messageId });
    expect(event.details).toEqual({ applicationId: sam, roleId: expect.any(String), kind: "update", delivery: "bounced", actor: "system" });
    expect(nonIdDetails(event.details as Record<string, unknown>, ENUMS)).toEqual([]);
    expect(JSON.stringify(await auditEvents())).not.toContain("secret.address");
    // The parser itself keeps only these three things.
    expect(parseDeliveryEvent(body, new Date())).toEqual({ emailId, delivery: "bounced", at: expect.any(Date) });
  });

  it("an event time in the future is taken as now", () => {
    const now = new Date("2026-12-15T12:00:00Z");
    const body = JSON.stringify({ type: "email.delivered", created_at: "2030-01-01T00:00:00Z", data: { email_id: "e1" } });
    expect(parseDeliveryEvent(body, now)?.at).toEqual(now);
  });
});

describe("E09-REQ-21, INV-5: a bounce needs the hiring manager and is not contact", () => {
  async function needsOf(hm: ReturnType<typeof actorFor>, roleId: string, sam: string) {
    return (await getRole(hm, roleId))!.needsYou[sam]?.map((r) => r.key) ?? [];
  }
  const bounce = async (emailId: string) => {
    const body = eventBody("email.bounced", emailId);
    await recordEmailEvent(sign(body), body, new Date(), SECRET);
  };

  it("adds 'Message bounced' on an open application and clears it when a later message is sent", async () => {
    const { hm, role, sam } = await setup();
    const first = await sendOne(hm, sam);
    expect(await needsOf(hm, role.id, sam)).not.toContain("message_bounced");
    await bounce(first.emailId);
    expect(await needsOf(hm, role.id, sam)).toContain("message_bounced");
    expect((await getRole(hm, role.id))!.needsYou[sam].find((r) => r.key === "message_bounced")).toMatchObject({ label: "Message bounced" });
    await sendOne(hm, sam);
    expect(await needsOf(hm, role.id, sam)).not.toContain("message_bounced");
  });

  it("no reason for a decided application", async () => {
    const { hm, role, sam } = await setup();
    const first = await sendOne(hm, sam);
    await bounce(first.emailId);
    expect(await declineApplication(hm, sam, { reason: "Not a fit" })).toMatchObject({ ok: true });
    expect(await needsOf(hm, role.id, sam)).not.toContain("message_bounced");
  });

  it("a bounced message is not contact, and a bounced decision message does not tell the candidate", async () => {
    const { hm, sam } = await setup();
    await ownerDb().execute(`update application set created_at = now() - interval '20 days' where id = '${sam}'`);
    await declineApplication(hm, sam, { reason: "Not a fit" });
    const decision = await sendOne(hm, sam, "decision");
    const sent = await listContacts(hm, sam);
    expect(sent.decisionTold).toBe(true);
    await bounce(decision.emailId);
    const after = await listContacts(hm, sam);
    expect(after.decisionTold).toBe(false);
    expect(after.lastContact!.lastContactOn).not.toBe(sent.lastContact!.lastContactOn);
  });
});
