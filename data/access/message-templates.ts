// Lists, adds and changes message templates.

import { fieldErrors, isUniqueViolation } from "@/data/core/errors";
import { fail, ok, type ActionResult } from "@/data/core/result";
import {
  createTemplateTx,
  DUPLICATE_TEMPLATE_NAME,
  activeWelcomeReminderTemplateTx,
  activeWelcomeTemplateTx,
  ensureWelcomeTemplateTx,
  welcomeTemplateProblem,
  listAllTemplatesTx,
  setTemplateRetiredTx,
  templateIdSchema,
  templateSchema,
  TEMPLATE_GONE,
  updateTemplateTx,
  type TemplateChange,
  type TemplateItem,
} from "@/data/comms/templates";
import { getDb } from "@/data/platform/db";
import { assertAccess, withAccess, type Actor, type Tx } from "./index";
import { hiringResult, permissionFirst } from "./roles";

/*
 * Templates (story 5.2, E05-REQ-18..23, 40). Every function needs
 * `message.send` (hiring manager, admin); an interviewer's attempt is refused
 * and recorded. Events `message_template.created`, `.updated`, `.retired`,
 * `.restored` on the template, with its kind only: never its name, subject or
 * body (INV-9). Templates are never deleted.
 */

/**
 * Every template, active then retired, for the Templates page. Church
 * content, not applicant data: the permission is checked (a refusal is
 * recorded and thrown) and the read records no allowed event.
 */
export async function listAllTemplates(actor: Actor | null): Promise<TemplateItem[]> {
  await assertAccess(actor, { permission: "message.send", action: "message_template.listed", record: { type: "message_template" } });
  return getDb().transaction(async (tx) => {
    await ensureWelcomeTemplateTx(tx);
    return listAllTemplatesTx(tx);
  });
}

/**
 * Epic 8 cleanup: notices for Settings → Templates when the Welcome or Welcome reminder template couldn't be sent as it
 * stands (retired, no `{welcome link}`, braces that can't be filled). The daily reminder job can't tell anyone, so
 * staff see it here. Same permission as the list; ids and wording only, no event.
 */
export async function getWelcomeTemplateNotices(actor: Actor | null): Promise<string[]> {
  await assertAccess(actor, { permission: "message.send", action: "message_template.listed", record: { type: "message_template" } });
  return getDb().transaction(async (tx) => {
    const notices = [
      welcomeTemplateProblem("Welcome", await activeWelcomeTemplateTx(tx)),
      welcomeTemplateProblem("Welcome reminder", await activeWelcomeReminderTemplateTx(tx)),
    ];
    return notices.filter((n): n is string => n !== null);
  });
}

const templateInvalid = <T>(error: Parameters<typeof fieldErrors>[0]) => fail<T>("invalid_input", "Check the highlighted fields.", fieldErrors(error));

/** E05-REQ-23: two saves of one name at once: the unique index refuses the second with the same answer. */
function templateResult<T>(error: unknown): ActionResult<T> {
  if (isUniqueViolation(error)) return fail("invalid_input", DUPLICATE_TEMPLATE_NAME, { name: DUPLICATE_TEMPLATE_NAME });
  return hiringResult(error);
}

/** E05-REQ-18, 21..23: adds an active template. Event `message_template.created`. */
export async function createTemplate(actor: Actor | null, input: unknown): Promise<ActionResult<TemplateItem>> {
  const refused = await permissionFirst<TemplateItem>(actor, "message.send", "message_template.created", { type: "message_template" });
  if (refused) return refused;
  const parsed = templateSchema.safeParse(input);
  if (!parsed.success) return templateInvalid(parsed.error);
  try {
    const created = await withAccess<TemplateItem>(
      actor,
      {
        permission: "message.send",
        action: "message_template.created",
        record: { type: "message_template", id: (t) => t.id },
        details: (t) => ({ kind: t.kind }),
      },
      (tx, a) => createTemplateTx(tx, a.userId, parsed.data),
    );
    return ok(created);
  } catch (error) {
    return templateResult(error);
  }
}

/**
 * Runs a template change; a change that alters nothing returns the template
 * with no event (`withAccess` records nothing when `run` returns null).
 */
async function changeTemplate(
  actor: Actor | null,
  id: string,
  action: string,
  run: (tx: Tx, userId: string) => Promise<TemplateChange | null>,
): Promise<ActionResult<TemplateItem>> {
  if (!templateIdSchema.safeParse(id).success) return fail("not_found", TEMPLATE_GONE);
  try {
    let unchanged: TemplateItem | null = null;
    const changed = await withAccess<TemplateItem | null>(
      actor,
      { permission: "message.send", action, record: { type: "message_template", id }, details: (t) => ({ kind: t.kind }) },
      async (tx, a) => {
        const change = await run(tx, a.userId);
        if (!change) return null;
        if (!change.changed) {
          unchanged = change.template;
          return null;
        }
        return change.template;
      },
    );
    const template = changed ?? unchanged;
    return template ? ok(template) : fail("not_found", TEMPLATE_GONE);
  } catch (error) {
    return templateResult(error);
  }
}

/**
 * E05-REQ-18, 20..23: changes name, kind, subject and body. Event
 * `message_template.updated`; the same values return ok with no event.
 * Messages already sent keep their text; the next draft uses the new text.
 * `expectedUpdatedAt` (ISO, from when the editor opened): a template changed
 * since then is refused with "This template changed since you opened it."
 * Retire and restore take it too.
 */
export async function updateTemplate(actor: Actor | null, id: string, input: unknown, expectedUpdatedAt?: string): Promise<ActionResult<TemplateItem>> {
  const refused = await permissionFirst<TemplateItem>(actor, "message.send", "message_template.updated", { type: "message_template", id });
  if (refused) return refused;
  const parsed = templateSchema.safeParse(input);
  if (!parsed.success) return templateInvalid(parsed.error);
  return changeTemplate(actor, id, "message_template.updated", (tx, userId) => updateTemplateTx(tx, id, userId, parsed.data, expectedUpdatedAt));
}

/** E05-REQ-19, 20: no longer offered when sending. Event `message_template.retired`; already retired: ok, no event. */
export async function retireTemplate(actor: Actor | null, id: string, expectedUpdatedAt?: string): Promise<ActionResult<TemplateItem>> {
  const refused = await permissionFirst<TemplateItem>(actor, "message.send", "message_template.retired", { type: "message_template", id });
  if (refused) return refused;
  return changeTemplate(actor, id, "message_template.retired", (tx, userId) => setTemplateRetiredTx(tx, id, userId, true, expectedUpdatedAt));
}

/** E05-REQ-19: offered again when sending. Event `message_template.restored`; already active: ok, no event. */
export async function restoreTemplate(actor: Actor | null, id: string, expectedUpdatedAt?: string): Promise<ActionResult<TemplateItem>> {
  const refused = await permissionFirst<TemplateItem>(actor, "message.send", "message_template.restored", { type: "message_template", id });
  if (refused) return refused;
  return changeTemplate(actor, id, "message_template.restored", (tx, userId) => setTemplateRetiredTx(tx, id, userId, false, expectedUpdatedAt));
}
