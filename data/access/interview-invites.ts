// The calendar files each staff interviewer is emailed, and the small words the interview emails share.

import { type UserActor } from "./index";
import { recordAuditEvent } from "@/data/core/audit";
import { errorFields } from "@/data/core/log";
import { ICS_FILENAME, icsContentType, type InviteMethod } from "@/data/comms/ics";
import { appBaseUrl } from "@/data/comms/interview-emails/event-words";
import { messageEmail } from "@/data/comms/email-body";
import { getDb } from "@/data/platform/db";
import { sendEmail } from "@/data/platform/email";

export type StaffSend = { email: string; subject: string; body: string; invite: string; method?: InviteMethod };

/** `interview-<id>@<host of BETTER_AUTH_URL>` (E14-REQ-16). */
export function icalUidFor(interviewId: string): string {
  let host = "localhost";
  try {
    const base = appBaseUrl();
    if (base) host = new URL(base).host;
  } catch {
    // An unusable address falls back to the placeholder host.
  }
  return `interview-${interviewId}@${host}`;
}

export function firstWord(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

/** E14-REQ-16: each staff interviewer's own `.ics`, through `sendEmail` directly (not rows in Messages). A failure is logged by interview id only. */
export async function sendStaffInvites(actor: UserActor, interviewId: string, sends: StaffSend[]): Promise<void> {
  let sent = 0;
  let failed = 0;
  for (const s of sends) {
    try {
      const mail = messageEmail(s.email, s.subject, s.body, actor.email);
      await sendEmail({ ...mail, attachments: [{ filename: ICS_FILENAME, content: s.invite, contentType: icsContentType(s.method ?? "REQUEST") }] });
      sent += 1;
    } catch (error) {
      failed += 1;
      console.error("interview.invite_failed", { interviewId, ...errorFields(error) });
    }
  }
  try {
    await recordAuditEvent(getDb(), {
      actorUserId: actor.userId,
      action: "interview.invites_sent",
      outcome: "allowed",
      recordType: "interview",
      recordId: interviewId,
      details: { sent, failed },
    });
  } catch (error) {
    console.error("interview.audit_failed", { interviewId, ...errorFields(error) });
  }
}
