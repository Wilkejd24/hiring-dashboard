"use server";

import { revalidatePath } from "next/cache";
import { actorFromSession, assertAccess } from "@/data/access";
import { draftMessage, sendMessage } from "@/data/access/messages";
import { declineApplication, moveStage } from "@/data/access/moves";
import { errorFields } from "@/data/core/log";
import { fail, type ActionResult } from "@/data/core/result";
import type { MessageStatus } from "@/data/comms/model";
import { requireStaffSession } from "@/data/identity/session";

/**
 * Story 16.4: actions on several candidates. The page calls these once per
 * candidate, and each goes through the same access function as the profile's
 * own action, so the permission, the rules, the history and the audit event are
 * those of doing it by hand. None of them revalidates: `bulkDoneAction` does it
 * once, after the last candidate.
 */

const FAILED = "Couldn't save just now. Try this candidate again from their profile.";

async function actor() {
  return actorFromSession(await requireStaffSession());
}

async function guarded<T>(call: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    return await call();
  } catch (error) {
    console.error("bulk action failed", errorFields(error));
    return fail("save_failed", FAILED);
  }
}

export async function bulkMoveAction(applicationId: string, input: { stageId: string; reason: string }): Promise<ActionResult<{ stageId: string }>> {
  const who = await actor();
  return guarded(() => moveStage(who, applicationId, input));
}

/** Declines only. No message is sent: telling the candidate is the decision-message flow's job. */
export async function bulkDeclineAction(applicationId: string, reason: string): Promise<ActionResult<unknown>> {
  const who = await actor();
  return guarded(() => declineApplication(who, applicationId, { reason }));
}

/** One message to one person: the template filled in for them, then the usual Send (held for the undo window). */
export async function bulkSendAction(
  applicationId: string,
  input: { messageId: string; templateId: string },
): Promise<ActionResult<{ status: MessageStatus; messageId: string }>> {
  const who = await actor();
  return guarded(async () => {
    const draft = await draftMessage(who, applicationId, input.templateId);
    if (!draft.ok) return draft;
    const { kind, subject, body } = draft.data;
    const sent = await sendMessage(who, applicationId, { messageId: input.messageId, templateId: input.templateId, kind, subject, body });
    if (!sent.ok) return sent;
    return { ok: true, data: { status: sent.data.status, messageId: sent.data.messageId } };
  });
}

export async function bulkDoneAction(): Promise<void> {
  await assertAccess(actorFromSession(await requireStaffSession()), { permission: "candidate.view", action: "application.bulk_done", record: { type: "application" } });
  revalidatePath("/", "layout");
}
