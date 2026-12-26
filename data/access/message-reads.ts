// Reads for a candidate's messages: the list, their replies, the templates on offer, a filled-in draft and the files that may be attached.

import { fail, ok, type ActionResult } from "@/data/core/result";
import {
  draftMessageTx,
  listTemplatesTx,
  type MessageDraft,
  type TemplateOption,
} from "@/data/comms/messages/templates";
import { listMessagesTx, type MessageItem } from "@/data/comms/messages/list";
import { attachableFilesTx, type AttachableFile } from "@/data/comms/attachments";
import { openRepliesTx, type ReplyItem } from "@/data/comms/inbound";
import { applicationIdSchema } from "@/data/hiring/candidates";
import { getDb } from "@/data/platform/db";
import { APPLICATION_NOT_FOUND } from "./candidates";
import { assertAccess, withAccess, type Actor } from "./index";
import { hiringResult, permissionFirst } from "./roles";

/**
 * The active templates for the Send message dialog. Templates are church
 * content, not applicant data: the permission is checked (a refusal is
 * recorded) and the read records no event.
 */
export async function listMessageTemplates(actor: Actor | null): Promise<TemplateOption[]> {
  await assertAccess(actor, { permission: "message.send", action: "message_template.listed", record: { type: "message_template" } });
  return getDb().transaction((tx) => listTemplatesTx(tx));
}

/**
 * Epic 16, story 3: the candidate's emailed replies, newest first, for whoever may view the candidate. `open` marks
 * them read, which clears "New reply" from Needs you: pass it only when they are on the screen.
 */
export async function listReplies(actor: Actor | null, applicationId: string, open: boolean): Promise<ReplyItem[]> {
  await assertAccess(actor, { permission: "candidate.view", action: "application.viewed", record: { type: "application", id: applicationId } });
  if (!applicationIdSchema.safeParse(applicationId).success) return [];
  return getDb().transaction((tx) => openRepliesTx(tx, applicationId, open));
}

/**
 * E05-REQ-13: the application's messages, newest first. Like documents, the
 * read records no event of its own (`application.viewed` covers the profile).
 */
export async function listMessages(actor: Actor | null, applicationId: string): Promise<MessageItem[]> {
  await assertAccess(actor, { permission: "candidate.view", action: "application.viewed", record: { type: "application", id: applicationId } });
  return getDb().transaction((tx) => listMessagesTx(tx, applicationId));
}

/**
 * E05-REQ-02, AD-26: the chosen template filled in with the server's data.
 * Event `message.drafted` on the application, with the template id and kind.
 */
export async function draftMessage(actor: Actor | null, applicationId: string, templateId: string): Promise<ActionResult<MessageDraft>> {
  const refused = await permissionFirst<MessageDraft>(actor, "message.send", "message.drafted", { type: "application", id: applicationId });
  if (refused) return refused;
  if (!applicationIdSchema.safeParse(applicationId).success) return fail("not_found", APPLICATION_NOT_FOUND);
  try {
    const draft = await withAccess<MessageDraft | null>(
      actor,
      {
        permission: "message.send",
        action: "message.drafted",
        record: { type: "application", id: applicationId },
        details: (d) => ({ roleId: d.roleId, templateId: d.templateId, kind: d.kind }),
      },
      (tx, a) => draftMessageTx(tx, applicationId, templateId, a.userId),
    );
    return draft ? ok(draft) : fail("not_found", APPLICATION_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}

/**
 * Epic 16, story 9: the files a message to this candidate may carry: the application's documents and the company
 * files. Needs `message.send`; no event of its own (`application.viewed` covers the profile).
 */
export async function listAttachableFiles(actor: Actor | null, applicationId: string): Promise<AttachableFile[]> {
  await assertAccess(actor, { permission: "message.send", action: "message.drafted", record: { type: "application", id: applicationId } });
  if (!applicationIdSchema.safeParse(applicationId).success) return [];
  return getDb().transaction((tx) => attachableFilesTx(tx, applicationId));
}
