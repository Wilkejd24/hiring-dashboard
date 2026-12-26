import { and, desc, eq, inArray, isNull, or } from "drizzle-orm";
import * as hiring from "@/data/hiring/schema";
import type { Tx } from "@/data/platform/db";
import { messageDeliveries, type MessageDelivery } from "./model";
import * as schema from "./schema";

/**
 * Delivery events (story 9.5, E09-REQ-18..22): the email service tells the dashboard, after a send, whether the
 * message was delivered, bounced or reported as unwanted. The webhook is signed in the Svix scheme the service
 * uses (`webhook-id`, `webhook-timestamp` and `webhook-signature` headers, HMAC-SHA256 with a `whsec_…` secret).
 * From an event only the message (found by the service's id for the email), the kind and its time are kept
 * (E09-REQ-22): never the address, subject or any other field. No permission is checked: callers reach this
 * through `data/access/email-events.ts`.
 */

/** A signed event older (or newer) than this is refused, so a captured request can't be replayed later. */
export const SIGNATURE_TOLERANCE_SECONDS = 5 * 60;

const encoder = new TextEncoder();
/** Longest `webhook-signature` header read, and the most signatures tried from it (an unsigned caller must not buy HMAC work). */
const MAX_SIGNATURE_HEADER = 512;
const MAX_SIGNATURES = 3;

function fromBase64(text: string): Uint8Array<ArrayBuffer> | null {
  try {
    const binary = atob(text);
    return Uint8Array.from(binary, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

export type SignedHeaders = { id: string | null; timestamp: string | null; signature: string | null };

/** The three signature headers, under either name the service has used (`webhook-…` or `svix-…`). */
export function signedHeaders(headers: Headers): SignedHeaders {
  const pick = (name: string) => headers.get(`webhook-${name}`) ?? headers.get(`svix-${name}`);
  return { id: pick("id"), timestamp: pick("timestamp"), signature: pick("signature") };
}

/**
 * True only for a body signed with `secret` (a `whsec_…` string) at a time within five minutes of `now`. The
 * signature header holds one or more space-separated `v1,<base64>` entries (a rotated secret signs with both);
 * any one that verifies is enough. Never throws: a missing or malformed secret, header or timestamp is false.
 */
export async function verifyDeliverySignature(secret: string | undefined, headers: SignedHeaders, body: string | Uint8Array, now: Date): Promise<boolean> {
  try {
    if (!secret || !headers.id || !headers.timestamp || !headers.signature) return false;
    // The service sends one signature, two while a secret is being replaced: more is not a real request.
    if (headers.signature.length > MAX_SIGNATURE_HEADER || headers.id.length > 200) return false;
    const seconds = Number(headers.timestamp);
    if (!Number.isInteger(seconds) || Math.abs(now.getTime() / 1000 - seconds) > SIGNATURE_TOLERANCE_SECONDS) return false;
    const keyBytes = fromBase64(secret.startsWith("whsec_") ? secret.slice("whsec_".length) : secret);
    if (!keyBytes || keyBytes.length === 0) return false;
    const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    // Verified over the bytes as they arrived, not over decoded text.
    const prefix = encoder.encode(`${headers.id}.${headers.timestamp}.`);
    const payload = typeof body === "string" ? encoder.encode(body) : body;
    const signed = new Uint8Array(prefix.length + payload.length);
    signed.set(prefix);
    signed.set(payload, prefix.length);
    for (const entry of headers.signature.split(" ").slice(0, MAX_SIGNATURES)) {
      const [version, value] = entry.split(",");
      if (version !== "v1" || !value) continue;
      const signature = fromBase64(value);
      if (signature && (await crypto.subtle.verify("HMAC", key, signature, signed))) return true;
    }
    return false;
  } catch {
    return false;
  }
}

/** The event kinds the dashboard records; every other kind (sent, opened, clicked, delayed…) is ignored. */
const EVENT_TYPES: Record<string, MessageDelivery> = {
  "email.delivered": "delivered",
  "email.bounced": "bounced",
  "email.complained": "complained",
};

export type DeliveryEvent = { emailId: string; delivery: MessageDelivery; at: Date };

/**
 * The part of a delivery event the dashboard keeps: which email (the service's id for it), what happened, and when.
 * Null for an event of another kind or one without an email id. Everything else in the body is dropped here.
 */
export function parseDeliveryEvent(body: string, now: Date): DeliveryEvent | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const event = parsed as { type?: unknown; created_at?: unknown; data?: { email_id?: unknown } | null };
  const delivery = typeof event.type === "string" ? EVENT_TYPES[event.type] : undefined;
  const emailId = event.data && typeof event.data === "object" ? event.data.email_id : undefined;
  if (!delivery || typeof emailId !== "string" || emailId.length === 0 || emailId.length > 100) return null;
  const when = typeof event.created_at === "string" ? new Date(event.created_at) : null;
  // An event time in the future, or none, is the time we heard of it.
  const at = when && !Number.isNaN(when.getTime()) && when.getTime() <= now.getTime() ? when : now;
  return { emailId, delivery, at };
}

/** A later report outranks an earlier one: a bounce is not undone by a delivery notice that arrives after it. */
const RANK: Record<MessageDelivery, number> = { delivered: 1, complained: 2, bounced: 3 };

export type DeliveryRecorded = { messageId: string; applicationId: string; roleId: string; kind: string; delivery: MessageDelivery };

/**
 * E09-REQ-19: records the delivery of the Sent message the service knows as `emailId`. Null when no Sent message
 * has that id (an email that isn't one of the dashboard's messages, or one not settled yet), or when the message
 * already has this or a stronger report: a repeated event changes nothing.
 */
export async function recordDeliveryTx(tx: Tx, event: DeliveryEvent): Promise<DeliveryRecorded | null> {
  const weaker = messageDeliveries.filter((d) => RANK[d] < RANK[event.delivery]);
  const [row] = await tx
    .update(schema.message)
    .set({ delivery: event.delivery, deliveryAt: event.at })
    .where(
      and(
        eq(schema.message.providerId, event.emailId),
        eq(schema.message.status, "sent"),
        or(isNull(schema.message.delivery), inArray(schema.message.delivery, weaker)),
      ),
    )
    .returning({ id: schema.message.id, applicationId: schema.message.applicationId, kind: schema.message.kind });
  if (!row) return null;
  const [app] = await tx.select({ roleId: hiring.application.roleId }).from(hiring.application).where(eq(hiring.application.id, row.applicationId));
  return { messageId: row.id, applicationId: row.applicationId, roleId: app.roleId, kind: row.kind, delivery: event.delivery };
}

/**
 * E09-REQ-21: of these applications, the ones whose newest Sent message bounced. A later Sent message (to a
 * corrected address, say) ends it, whatever that one's own delivery turns out to be.
 */
export async function bouncedApplicationsTx(tx: Tx, applicationIds: string[]): Promise<Set<string>> {
  if (applicationIds.length === 0) return new Set();
  const rows = await tx
    .selectDistinctOn([schema.message.applicationId], { applicationId: schema.message.applicationId, delivery: schema.message.delivery })
    .from(schema.message)
    .where(and(inArray(schema.message.applicationId, applicationIds), eq(schema.message.status, "sent")))
    // `id` (UUID v7, time-ordered) settles two messages sent in the same millisecond.
    .orderBy(schema.message.applicationId, desc(schema.message.sentAt), desc(schema.message.id));
  return new Set(rows.filter((r) => r.delivery === "bounced").map((r) => r.applicationId));
}

/** Whether any message was ever recorded with this service id (in any status). */
export async function knownEmailIdTx(tx: Tx, emailId: string): Promise<boolean> {
  const [row] = await tx.select({ id: schema.message.id }).from(schema.message).where(eq(schema.message.providerId, emailId)).limit(1);
  return row !== undefined;
}
