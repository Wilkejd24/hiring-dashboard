import { messageEmail } from "@/data/comms/email-body";
import { staffBaseUrl } from "@/data/core/addresses";
import { errorFields } from "@/data/core/log";
import { markMentionsSeenTx, mentionEmailFactsTx, unseenMentionsTx, type MentionItem } from "@/data/hiring/mentions";
import { applicationIdSchema } from "@/data/hiring/candidates";
import { runAfterResponse } from "@/data/http/after-response";
import { getDb } from "@/data/platform/db";
import { sendEmail } from "@/data/platform/email";
import { COMMS_ACTOR, recordSystemEvent, withAccess, type Actor } from "./index";
import { canSee, roleScopeTx, staffWhoSeeRoleTx } from "./role-limit";

/**
 * Mentions through the data access layer (Epic 16 story 7): the email each
 * newly named person gets, and their unopened mentions.
 */

export type { MentionItem };

/** After the response, so a slow or failed email never touches the save. */
export function sendMentionEmailsLater(noteId: string, userIds: string[]): void {
  if (userIds.length > 0) runAfterResponse(() => sendMentionEmails(noteId, userIds));
}

/**
 * One email each, keyed to the note and the person so a retry can't deliver
 * twice. It names who, the candidate and the role, and links to the profile;
 * never the note's text. Never throws; logs ids and the error's kind only.
 */
export async function sendMentionEmails(noteId: string, userIds: readonly string[]): Promise<void> {
  try {
    const base = staffBaseUrl();
    if (!base) {
      console.error("mention_email.failed", { noteId, missing: "BETTER_AUTH_URL" });
      return;
    }
    const found = await getDb().transaction(async (tx) => {
      const facts = await mentionEmailFactsTx(tx, noteId, userIds);
      if (!facts) return null;
      // Read again at send time: access may have changed since the save.
      const allowed = new Set((await staffWhoSeeRoleTx(tx, facts.roleId)).map((p) => p.userId));
      return { ...facts, recipients: facts.recipients.filter((r) => allowed.has(r.userId)) };
    });
    if (!found || found.recipients.length === 0) return;

    const subject = `${found.authorName} mentioned you in a note`.replace(/\s+/g, " ");
    const body = [
      `${found.authorName} mentioned you in a note about ${found.candidateName} (${found.roleTitle}).`,
      `Read it:\n${base}/roles/${found.roleId}/applications/${found.applicationId}?tab=activity&note=${noteId}`,
      `Change or turn off these emails:\n${base}/alerts`,
    ].join("\n\n");
    const sent: string[] = [];
    let failed = 0;
    for (const to of found.recipients) {
      try {
        await sendEmail({ ...messageEmail(to.email, subject, body), idempotencyKey: `mention:${noteId}:${to.userId}` });
        sent.push(to.userId);
      } catch (error) {
        failed += 1;
        console.error("mention_email.send_failed", { noteId, userId: to.userId, ...errorFields(error) });
      }
    }
    await getDb().transaction((tx) =>
      recordSystemEvent(tx, COMMS_ACTOR, {
        action: "mention_email.sent",
        record: { type: "note", id: noteId },
        details: { noteId, recipientUserIds: sent, failedCount: failed },
      }),
    );
  } catch (error) {
    console.error("mention_email.failed", { noteId, ...errorFields(error) });
  }
}

/** The signed-in person's unopened mentions, on candidates they may still see. Event `mentions.listed`, the count only. */
export async function listMyMentions(actor: Actor | null): Promise<MentionItem[]> {
  return withAccess(
    actor,
    { permission: "candidate.view", action: "mentions.listed", record: { type: "role" }, details: (r) => ({ count: r.length }) },
    async (tx, a) => {
      const scope = await roleScopeTx(tx, a);
      return (await unseenMentionsTx(tx, a.userId)).filter((m) => canSee(scope, m.roleId, m.applicationId));
    },
  );
}

/** The person opened this candidate: their mentions there are done. Event `mentions.opened` when any were. */
export async function markMentionsSeen(actor: Actor | null, applicationId: string): Promise<void> {
  if (!applicationIdSchema.safeParse(applicationId).success) return;
  await withAccess<{ count: number } | null>(
    actor,
    { permission: "candidate.view", action: "mentions.opened", record: { type: "application", id: applicationId }, details: (r) => ({ count: r.count }) },
    async (tx, a) => {
      const count = await markMentionsSeenTx(tx, a.userId, applicationId);
      return count ? { count } : null;
    },
  );
}
