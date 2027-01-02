// Lists, logs and corrects the contacts staff made with a candidate outside the app.

import { fieldErrors } from "@/data/core/errors";
import { fail, ok, type ActionResult } from "@/data/core/result";
import {
  CONTACT_NOT_FOUND,
  contactCorrectionSchema,
  contactIdSchema,
  contactSchema,
  correctContactTx,
  lastContactByApplicationTx,
  listContactsTx,
  logContactTx,
  type ContactCorrected,
  type ContactItem,
  type ContactLogged,
  type LastContact,
} from "@/data/comms/contacts";
import { noMessageViewTx, type NoMessageView } from "@/data/comms/no-message";
import { isToldTx } from "@/data/comms/told";
import { can } from "@/data/identity/permissions";
import { getActorStateTx } from "@/data/identity/users";
import { applicationIdSchema } from "@/data/hiring/candidates";
import { getDb } from "@/data/platform/db";
import { APPLICATION_NOT_FOUND } from "./candidates";
import { assertNotArchivedTx } from "@/data/hiring/archive";
import { assertAccess, withAccess, type Actor } from "./index";
import { hiringResult, permissionFirst } from "./roles";

/*
 * Logged contacts and the no-contact flag (story 5.3, E05-REQ-24..31, 40,
 * INV-5, AD-28). Logging needs `message.send` (hiring manager, admin); an
 * interviewer's attempt is refused and recorded. Reading needs
 * `candidate.view`. Event `contact.logged` with ids, the way and
 * `isDecision` only: never the note (INV-9).
 */

/**
 * E05-REQ-29: the application's logged contacts, newest first, its last
 * contact (E05-REQ-24..26), and whether the candidate is told for the current
 * decision (E05-REQ-42: the profile's decision prompt reads the same rule as
 * the readout and the batch). Like messages, the read records no event of its
 * own (`application.viewed` covers the profile).
 */
export async function listContacts(
  actor: Actor | null,
  applicationId: string,
  now: Date = new Date(),
): Promise<{ contacts: ContactItem[]; lastContact: LastContact | null; decisionTold: boolean; noMessage: NoMessageView | null }> {
  await assertAccess(actor, { permission: "candidate.view", action: "application.viewed", record: { type: "application", id: applicationId } });
  if (!applicationIdSchema.safeParse(applicationId).success) return { contacts: [], lastContact: null, decisionTold: false, noMessage: null };
  return getDb().transaction(async (tx) => ({
    contacts: await listContactsTx(tx, applicationId),
    lastContact: (await lastContactByApplicationTx(tx, [applicationId], now)).get(applicationId) ?? null,
    decisionTold: await isToldTx(tx, applicationId, now),
    noMessage: await noMessageViewTx(tx, applicationId, now),
  }));
}

/**
 * E05-REQ-28..30: logs a call, an outside email, a meeting or another
 * contact, today or earlier, optionally as the decision. It resets the
 * no-contact clock and adds a `contact_logged` history entry.
 * Event `contact.logged` on the contact.
 */
export async function logContact(actor: Actor | null, applicationId: string, input: unknown, now: Date = new Date()): Promise<ActionResult<{ contactId: string }>> {
  const refused = await permissionFirst<{ contactId: string }>(actor, "message.send", "contact.logged", { type: "application", id: applicationId });
  if (refused) return refused;
  const parsed = contactSchema.safeParse(input);
  if (!parsed.success) return fail("invalid_input", "Check the highlighted fields.", fieldErrors(parsed.error));
  if (!applicationIdSchema.safeParse(applicationId).success) return fail("not_found", APPLICATION_NOT_FOUND);
  try {
    const logged = await withAccess<ContactLogged | null>(
      actor,
      {
        permission: "message.send",
        action: "contact.logged",
        record: { type: "logged_contact", id: (c) => c.contactId },
        details: (c) => ({ applicationId: c.applicationId, roleId: c.roleId, way: c.way, isDecision: c.isDecision }),
      },
      async (tx, a) => {
        // Story 6.11: an archived candidate is read only (recorded with rule `archived`).
        await assertNotArchivedTx(tx, applicationId);
        return logContactTx(tx, applicationId, a.userId, parsed.data, now);
      },
    );
    return logged ? ok({ contactId: logged.contactId }) : fail("not_found", APPLICATION_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}

export type ContactCorrection = { changed: boolean };

/**
 * E05-REQ-47..49 (D12, story 5.5): corrects a logged contact's date or its
 * "This was the decision" tick, with a reason of 1 to 1,000 characters. Needs
 * `message.send`, and the domain rule: only the person who logged it, or an
 * admin (read again in the transaction), may; anyone else is refused and
 * recorded with rule `not_logger`. Event `contact.corrected` on the contact
 * with ids, `isDecision` and the names of the changed fields: never the
 * reason or the note (INV-9; the reason is kept in the history). The same
 * values return ok with `changed: false` and record nothing. An archived
 * candidate's contact is refused (story 6.11, rule `archived`).
 */
export async function correctContact(actor: Actor | null, contactId: string, input: unknown, now: Date = new Date()): Promise<ActionResult<ContactCorrection>> {
  const refused = await permissionFirst<ContactCorrection>(actor, "message.send", "contact.corrected", { type: "logged_contact", id: contactId });
  if (refused) return refused;
  const parsed = contactCorrectionSchema.safeParse(input);
  if (!parsed.success) return fail("invalid_input", "Check the highlighted fields.", fieldErrors(parsed.error));
  if (!contactIdSchema.safeParse(contactId).success) return fail("not_found", CONTACT_NOT_FOUND);
  try {
    let unchanged = false;
    const corrected = await withAccess<ContactCorrected | null>(
      actor,
      {
        permission: "message.send",
        action: "contact.corrected",
        record: { type: "logged_contact", id: contactId },
        details: (c) => ({ applicationId: c.applicationId, roleId: c.roleId, changed: c.changed, isDecision: c.isDecision }),
      },
      async (tx, a) => {
        const state = await getActorStateTx(tx, a.userId);
        const result = await correctContactTx(tx, contactId, { userId: a.userId, isAdmin: can(state, "contact.correct_any") }, parsed.data, now);
        // Story 6.11: an archived candidate is read only (rolls the correction back; recorded with rule `archived`).
        if (result) await assertNotArchivedTx(tx, result.applicationId);
        if (result && result.changed.length === 0) {
          unchanged = true;
          return null;
        }
        return result;
      },
    );
    if (corrected) return ok({ changed: true });
    return unchanged ? ok({ changed: false }) : fail("not_found", CONTACT_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}
