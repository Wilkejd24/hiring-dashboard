// The templates the Send message dialog offers, and a draft filled in from one.

import { and, asc, eq, isNull } from "drizzle-orm";
import { HiringInputError } from "@/data/hiring/errors";
import { type Tx } from "@/data/platform/db";
import { fillInValues, fillTemplate } from "../fill-ins";
import { sendableMessageKinds, type MessageKind, type SendableMessageKind } from "../model";
import * as schema from "../schema";
import { templateIdSchema } from "./input";
import { recipientTx, senderTx } from "./recipient";
import { TEMPLATE_NOT_FOUND } from "./refusals";

const isSendable = (kind: MessageKind): kind is SendableMessageKind => (sendableMessageKinds as readonly string[]).includes(kind);

export type TemplateOption = { id: string; name: string; kind: SendableMessageKind };

/** The active templates for the Send message dialog (E05-REQ-20: retired ones are not offered), updates first, by name. */
export async function listTemplatesTx(tx: Tx): Promise<TemplateOption[]> {
  const rows = await tx
    .select({ id: schema.messageTemplate.id, name: schema.messageTemplate.name, kind: schema.messageTemplate.kind })
    .from(schema.messageTemplate)
    .where(isNull(schema.messageTemplate.retiredAt))
    .orderBy(asc(schema.messageTemplate.kind), asc(schema.messageTemplate.name));
  return rows.filter((r): r is TemplateOption => isSendable(r.kind));
}

export async function activeTemplateTx(tx: Tx, templateId: string) {
  if (!templateIdSchema.safeParse(templateId).success) return null;
  const [found] = await tx
    .select()
    .from(schema.messageTemplate)
    .where(and(eq(schema.messageTemplate.id, templateId), isNull(schema.messageTemplate.retiredAt)));
  return found && isSendable(found.kind) ? found : null;
}

export type MessageDraft = {
  applicationId: string;
  roleId: string;
  templateId: string;
  kind: SendableMessageKind;
  subject: string;
  body: string;
};

/**
 * E05-REQ-02, AD-26: the template's subject and body with the fill-ins
 * replaced from the server's data (the person's name, the role's current
 * title, the sender's name). Null when the application is unknown; an unknown
 * or retired template is `not_found`.
 */
export async function draftMessageTx(tx: Tx, applicationId: string, templateId: string, senderUserId: string): Promise<MessageDraft | null> {
  const recipient = await recipientTx(tx, applicationId);
  if (!recipient) return null;
  const template = await activeTemplateTx(tx, templateId);
  if (!template) throw new HiringInputError("not_found", TEMPLATE_NOT_FOUND);
  const sender = await senderTx(tx, senderUserId);
  const values = fillInValues({ personName: recipient.personName, roleTitle: recipient.roleTitle, senderName: sender.name });
  return {
    applicationId,
    roleId: recipient.roleId,
    templateId: template.id,
    kind: template.kind as SendableMessageKind,
    subject: fillTemplate(template.subject, values),
    body: fillTemplate(template.body, values),
  };
}
