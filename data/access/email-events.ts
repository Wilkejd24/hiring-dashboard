import { knownEmailIdTx, parseDeliveryEvent, recordDeliveryTx, signedHeaders, verifyDeliverySignature, type DeliveryRecorded } from "@/data/comms/delivery";
import { parseReceivedEvent } from "@/data/comms/inbound-parse";
import { getDb } from "@/data/platform/db";
import { receiveEmail } from "./inbound-email";
import { COMMS_ACTOR, recordSystemEvent } from "./index";

/**
 * The email service's delivery events through the data access layer (story 9.5, E09-REQ-18, 19, 22, 26).
 * The caller is the service, not a person: the request proves itself with a signature and nothing else, so
 * there is no permission to check. An event that isn't validly signed stores nothing and records nothing
 * (a flood of forged requests must not grow the log). A signed event records its delivery on the message and
 * writes one system event, `message.delivery_recorded`, with ids and the kind only (INV-9).
 */

/** A real event is a few hundred bytes; anything over this is refused before it is read further. */
export const MAX_EVENT_BYTES = 64 * 1024;

/** An event this young for an id no message has is probably ahead of the send settling; the service is asked to try again. */
export const RETRY_WINDOW_MS = 2 * 60 * 1000;

export type EmailEventAnswer = { status: 200 | 401 | 413 | 503; recorded: boolean };

/**
 * E09-REQ-18: `body` is the raw request text, signed as received. 401 for a missing, forged or stale signature
 * (also when no signing secret is configured: it fails closed). 200 otherwise, whether or not the event was
 * one the dashboard records, so the service doesn't retry events that don't matter; `recorded` says if a message changed.
 * 503 for a signed, recordable event under two minutes old whose email id no message has yet: a fast bounce can
 * arrive before the send is settled, and the service tries again (INV-5).
 */
export async function recordEmailEvent(
  headers: Headers,
  body: string | Uint8Array,
  now: Date = new Date(),
  secret: string | undefined = process.env.EMAIL_WEBHOOK_SECRET,
): Promise<EmailEventAnswer> {
  if (body.length > MAX_EVENT_BYTES) return { status: 413, recorded: false };
  const text = typeof body === "string" ? body : new TextDecoder().decode(body);
  if (!(await verifyDeliverySignature(secret, signedHeaders(headers), body, now))) return { status: 401, recorded: false };
  // Epic 16, story 3: mail received for the dashboard arrives on the same signed endpoint.
  const received = parseReceivedEvent(text);
  if (received) return receiveEmail(received, now);
  const event = parseDeliveryEvent(text, now);
  if (!event) return { status: 200, recorded: false };
  let early = false;
  const recorded = await getDb().transaction(async (tx): Promise<DeliveryRecorded | null> => {
    const result = await recordDeliveryTx(tx, event);
    if (result) {
      await recordSystemEvent(tx, COMMS_ACTOR, {
        action: "message.delivery_recorded",
        record: { type: "message", id: result.messageId },
        details: { applicationId: result.applicationId, roleId: result.roleId, kind: result.kind, delivery: result.delivery },
      });
    } else {
      early = now.getTime() - event.at.getTime() < RETRY_WINDOW_MS && !(await knownEmailIdTx(tx, event.emailId));
    }
    return result;
  });
  if (early) return { status: 503, recorded: false };
  return { status: 200, recorded: recorded !== null };
}
