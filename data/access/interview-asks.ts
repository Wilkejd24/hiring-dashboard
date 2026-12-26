import { eq } from "drizzle-orm";
import { can } from "@/data/identity/permissions";
import { accessColumns } from "@/data/identity/who-can";
import { isRecordAllowed } from "./role-limit";
import { staffBaseUrl } from "@/data/core/addresses";
import { user } from "@/data/core/schema";
import type { Tx } from "@/data/platform/db";
import { requestedTimeEmail } from "@/data/comms/interview-emails/to-staff";
import { errorFields } from "@/data/core/log";
import { confirmExpiry, signConfirmToken } from "@/data/hiring/confirm-token";
import type { StaffChoice } from "@/data/hiring/interview-staff";
import { sendEmail } from "@/data/platform/email";

/**
 * The staff email about a requested time (stories 14.5 and 15.3). With one interviewer the scheduler gets
 * the one-click Confirm. With two or more each interviewer gets their own Confirm and "Doesn't work", and a
 * scheduler who is not one of them is told, with no buttons. Sent directly (not a row in Messages): staff mail.
 */

export type Ask = {
  interviewId: string;
  applicationId: string;
  roleId: string;
  candidateName: string;
  roleTitle: string;
  typeName: string | null;
  title: string;
  lengthMinutes: number;
  startsAt: Date;
  backupStartsAt: Date | null;
  requestedAt: Date;
  /** The interviewers to ask (two or more), or the one person to tell (the single-interviewer flow). */
  recipients: StaffChoice[];
  group: boolean;
  backupRound: boolean;
  /** Group flow: the scheduler when they are not an interviewer. */
  inform: StaffChoice | null;
};

/** Epic 16 story 2 and 19.1: these emails name the candidate, so only those of `staff` who may see them now are kept. */
export async function whoMaySeeTx(tx: Tx, applicationId: string, staff: StaffChoice[]): Promise<StaffChoice[]> {
  const allowed: StaffChoice[] = [];
  for (const person of staff) {
    const [row] = await tx.select(accessColumns).from(user).where(eq(user.id, person.id));
    const viewer = { userId: person.id, ...row };
    if (can(viewer, "candidate.view") && await isRecordAllowed(tx, viewer, { permission: "candidate.view", action: "application.viewed", record: { type: "application", id: applicationId } })) allowed.push(person);
  }
  return allowed;
}

export async function sendAsks(ask: Ask): Promise<void> {
  const base = staffBaseUrl();
  const people = [...ask.recipients.map((r) => ({ ...r, answer: true })), ...(ask.inform ? [{ ...ask.inform, answer: false }] : [])];
  for (const person of people) {
    try {
      const token = person.answer
        ? await signConfirmToken({ i: ask.interviewId, t: ask.startsAt.getTime(), r: ask.requestedAt.getTime(), u: person.id, e: confirmExpiry(ask.requestedAt, ask.startsAt) })
        : null;
      const confirmUrl = base && token ? `${base}/interviews/confirm/${token}` : null;
      const mail = requestedTimeEmail({
        candidateName: ask.candidateName,
        roleTitle: ask.roleTitle,
        typeName: ask.typeName,
        title: ask.title,
        lengthMinutes: ask.lengthMinutes,
        startsAt: ask.startsAt,
        backupStartsAt: ask.backupStartsAt,
        confirmUrl,
        profileUrl: base ? `${base}/roles/${ask.roleId}/applications/${ask.applicationId}` : null,
        ...(ask.group ? { group: { answer: person.answer, declineUrl: base && token ? `${base}/interviews/decline/${token}` : null, backupRound: ask.backupRound } } : {}),
      });
      await sendEmail({ to: person.email, subject: mail.subject, text: mail.text, html: mail.html });
    } catch (error) {
      console.error("interview.request_email_failed", { interviewId: ask.interviewId, ...errorFields(error) });
    }
  }
}
