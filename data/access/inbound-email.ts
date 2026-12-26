import {
  conversationTx,
  inboundDomain,
  inboundSeenTx,
  recordInboundTx,
  standInsTx,
} from "@/data/comms/inbound";
import { type ReceivedEvent } from "@/data/comms/inbound-parse";
import { errorFields } from "@/data/core/log";
import { getDb } from "@/data/platform/db";
import { type InboundAnswer, ok, later, settle } from "./inbound-settle";
import { sendCopy, staffAddressTx } from "./inbound-staff-copy";
import { keepReply } from "./inbound-reply-keep";
import { forward } from "./inbound-forward";

/**
 * Mail received for the dashboard (Epic 16, story 3), after `recordEmailEvent` has checked the signature. There is
 * no person and no permission: the request proves itself by its signature, and a reply proves which conversation it
 * belongs to by the private address it was sent to, never by who it says it is from.
 *
 * A reply goes on the candidate's profile and a copy to the staff member. Mail that matches nothing is forwarded to
 * the normal mailbox when it was sent to `jobs@` or to a reply address we no longer know (an archived or deleted
 * candidate's included, and nothing about them is written); anything else is dropped and counted.
 *
 * **The candidate never gets a copy of their own reply** (the hiring manager's rule), nor any "we got it" email: the
 * copy goes only to the staff member who wrote the message, and is not sent at all when the address it would go to is
 * the candidate's own or the one the reply came from. Someone who can no longer see the candidate (a limited role)
 * never gets it: the role's hiring lead does, or else an admin, and on a limited role the shared mailbox never does. `503` asks the
 * email service to deliver the event again later: nothing is lost by a failure here.
 */

export async function receiveEmail(event: ReceivedEvent, now: Date = new Date()): Promise<InboundAnswer> {
  const domain = inboundDomain();
  // Receiving is not set up: as before this story (no reply address was ever handed out).
  if (!domain) return ok();
  try {
    return await receive(event, domain, now);
  } catch (error) {
    console.error("inbound_email.failed", errorFields(error));
    return later;
  }
}

async function receive(event: ReceivedEvent, domain: string, now: Date): Promise<InboundAnswer> {
  const seen = await getDb().transaction((tx) => inboundSeenTx(tx, event.emailId));
  if (seen && seen !== "pending" && seen !== "forwarding") {
    // A repeat delivery does nothing twice; a reply whose staff copy failed still owes it.
    if (seen === "reply") return (await sendCopy(event.emailId, now)) ? ok() : later;
    return ok();
  }
  const local = event.recipients.filter((r) => r.endsWith(`@${domain}`)).map((r) => r.slice(0, -(domain.length + 1)));
  if (local.length === 0) return ok();
  // Written down before anything can fail, so an email that never gets through still shows on Needs you.
  if (!seen) await getDb().transaction((tx) => recordInboundTx(tx, event.emailId, "pending", now));
  if (event.from.endsWith(`@${domain}`)) return settle(event, "dropped", now);
  const tokens = local.flatMap((l) => /^r-([a-z2-7]{26})$/.exec(l)?.[1] ?? []);
  const found = await getDb().transaction(async (tx) => {
    for (const token of tokens) {
      const conversation = await conversationTx(tx, token);
      if (conversation) return { token, conversation };
    }
    return null;
  });
  if (found && !found.conversation.archived) return keepReply(event, found.token, found.conversation, now);
  if (found) {
    const { roleId, userId, applicationId } = found.conversation;
    // The shared mailbox as before, unless the role is limited: then only someone who may see it.
    const to = await getDb().transaction(async (tx) =>
      (await standInsTx(tx, roleId)).limited ? staffAddressTx(tx, userId, roleId, applicationId) : (process.env.EMAIL_REPLY_TO?.trim() ?? ""),
    );
    // Never to the candidate's own address, whatever the mailbox or an account is set to.
    const theirs = to.toLowerCase() === found.conversation.candidateEmail?.toLowerCase();
    return to && !theirs ? forward(event, now, to) : settle(event, "not_forwarded", now);
  }
  if (local.some((l) => l === "jobs" || l.startsWith("r-"))) return forward(event, now, process.env.EMAIL_REPLY_TO?.trim() ?? "");
  return settle(event, "dropped", now);
}
