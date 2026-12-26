// Emails each staff interviewer their own calendar file.

import { recordAuditEvent } from "@/data/core/audit";
import { errorFields } from "@/data/core/log";
import { ICS_FILENAME, icsContentType } from "@/data/comms/ics";
import { messageEmail } from "@/data/comms/email-body";
import { getDb } from "@/data/platform/db";
import { sendEmail } from "@/data/platform/email";

export type StaffSend = { email: string; subject: string; body: string; invite: string };

/** Each staff interviewer's own `.ics` (the not-connected and the fallback paths), through `sendEmail` directly. */
export async function sendStaffInvites(actor: { userId: string; email: string }, interviewId: string, sends: StaffSend[]): Promise<void> {
  let sent = 0;
  let failed = 0;
  for (const s of sends) {
    try {
      const mail = messageEmail(s.email, s.subject, s.body, actor.email);
      await sendEmail({ ...mail, attachments: [{ filename: ICS_FILENAME, content: s.invite, contentType: icsContentType("REQUEST") }] });
      sent += 1;
    } catch (error) {
      failed += 1;
      console.error("interview.invite_failed", { interviewId, ...errorFields(error) });
    }
  }
  try {
    await recordAuditEvent(getDb(), { actorUserId: actor.userId, action: "interview.invites_sent", outcome: "allowed", recordType: "interview", recordId: interviewId, details: { sent, failed } });
  } catch (error) {
    console.error("interview.audit_failed", { interviewId, ...errorFields(error) });
  }
}
