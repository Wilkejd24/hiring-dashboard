import { fail, ok, type ActionResult } from "@/src/core/result";
import type { DocumentListItem } from "@/src/hiring/documents";
import { rowActions, type RowActionKey } from "@/src/hiring/row-actions";
import { stageLabelText } from "@/src/hiring/setup-definition";
import { can, type AppRole } from "@/src/identity/permissions";
import { isAccessRefused, type Actor } from "./index";
import { APPLICATION_NOT_FOUND, getApplication, type ApplicationProfile } from "./candidates";
import { listDocuments } from "./documents";
import { listMessageTemplates, type TemplateOption } from "./messages";

/** The row dialogs that need something the list doesn't have. */
export type RowDialog = "message" | "note" | "resume" | "decline" | "remove";

export type RowDialogData = {
  name: string;
  email: string | null;
  stageText: string;
  /** Decline may send the decision message. */
  canSend: boolean;
  canDecline: boolean;
  templates: TemplateOption[];
  mentionable: ApplicationProfile["mentionable"];
  documents: DocumentListItem[];
  applicationCount: number;
};

/**
 * Story 17.3: the one read behind a row dialog. It is the candidate page's read
 * (same check, same `application.viewed` event), then the page's rules on what
 * may be done now; only what that dialog shows is returned.
 */
export async function openRowDialog(actor: Actor | null, roleId: string, applicationId: string, dialog: RowDialog): Promise<ActionResult<RowDialogData>> {
  let app: ApplicationProfile | null;
  try {
    app = await getApplication(actor, applicationId, roleId);
  } catch (error) {
    if (!isAccessRefused(error)) throw error;
    return fail("not_permitted", "You can't open this candidate.");
  }
  if (!app || actor?.kind !== "user") return fail("not_found", APPLICATION_NOT_FOUND);
  const appRole: AppRole = app.invitedOnly ? "interviewer" : actor.appRole;
  const documents = dialog === "resume" ? (await listDocuments(actor, app.id)).filter((d) => !d.questionnaire) : [];
  const allowed: RowActionKey[] = rowActions({
    appRole,
    archived: app.archived !== null,
    outcome: app.outcome,
    hasEmail: Boolean(app.person.email),
    hasResume: documents.length > 0,
  });
  if (!allowed.includes(dialog)) {
    return fail("changed", `That isn't available for ${app.person.name} any more. The list now shows where they are.`);
  }
  // Permission only: without an address the Decline dialog says so, as on the candidate page.
  const canSend = app.archived === null && can(appRole, "message.send");
  return ok({
    name: app.person.name,
    email: app.person.email,
    stageText: stageLabelText(app.stage),
    canSend,
    canDecline: allowed.includes("decline"),
    templates: canSend && dialog !== "note" && dialog !== "resume" ? await listMessageTemplates(actor) : [],
    mentionable: dialog === "note" ? app.mentionable : [],
    documents,
    applicationCount: app.otherApplications.length + 1,
  });
}
