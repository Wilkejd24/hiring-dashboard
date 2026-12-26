import { fieldErrors } from "@/data/core/errors";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { applicationIdSchema } from "@/data/hiring/candidates";
import { editNoteTx, noteIdSchema, noteSchema, replyToNoteTx, writeNoteTx, type NoteEdit, type NoteWritten } from "@/data/hiring/notes";
import { APPLICATION_NOT_FOUND } from "./candidates";
import { withAccess, type Actor } from "./index";
import { sendMentionEmailsLater } from "./mentions";
import { staffWhoSeeRoleTx } from "./role-limit";
import { hiringResult, permissionFirst } from "./roles";

/**
 * Notes through the data access layer (E02-REQ-21..24, AD-4, AD-20). Both
 * writing and editing need `note.write_own` (all three app roles); editing
 * another user's note is refused by the domain and recorded with rule
 * `not_author`. Audit details hold ids only, never note text (AD-15).
 */

/** Audit details: who was newly mentioned, as ids. */
const mentionDetails = (mentioned: string[]) => (mentioned.length ? { mentionedUserIds: mentioned } : {});

export const NOTE_NOT_FOUND = "This note isn't available. Reload the page.";

/** E02-REQ-21: writes a note on the application. Event `note.created` on the note. */
export async function writeNote(actor: Actor | null, applicationId: string, input: unknown): Promise<ActionResult<{ noteId: string }>> {
  const refused = await permissionFirst<{ noteId: string }>(actor, "note.write_own", "note.created", {
    type: "application",
    id: applicationId,
  });
  if (refused) return refused;
  const parsed = noteSchema.safeParse(input);
  if (!parsed.success) return fail("invalid_input", "Write a note first.", fieldErrors(parsed.error));
  if (!applicationIdSchema.safeParse(applicationId).success) return fail("not_found", APPLICATION_NOT_FOUND);
  try {
    const written = await withAccess<NoteWritten | null>(
      actor,
      {
        permission: "note.write_own",
        action: "note.created",
        record: { type: "note", id: (n) => n.noteId },
        details: (n) => ({ applicationId: n.applicationId, roleId: n.roleId, ...mentionDetails(n.mentioned) }),
      },
      (tx, a) => writeNoteTx(tx, applicationId, a.userId, parsed.data, staffWhoSeeRoleTx),
    );
    if (written) sendMentionEmailsLater(written.noteId, written.mentioned);
    return written ? ok({ noteId: written.noteId }) : fail("not_found", APPLICATION_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}

/**
 * Epic 16 story 7: a reply under a note, by anyone who can write notes on that
 * candidate. Event `note.created` on the reply, with the note it answers.
 */
export async function replyToNote(actor: Actor | null, noteId: string, input: unknown): Promise<ActionResult<{ noteId: string }>> {
  const refused = await permissionFirst<{ noteId: string }>(actor, "note.write_own", "note.created", { type: "note", id: noteId });
  if (refused) return refused;
  const parsed = noteSchema.safeParse(input);
  if (!parsed.success) return fail("invalid_input", "Write a reply first.", fieldErrors(parsed.error));
  if (!noteIdSchema.safeParse(noteId).success) return fail("not_found", NOTE_NOT_FOUND);
  try {
    const written = await withAccess<NoteWritten | null>(
      actor,
      {
        permission: "note.write_own",
        action: "note.created",
        record: { type: "note", id: (n) => n.noteId },
        details: (n) => ({ applicationId: n.applicationId, roleId: n.roleId, replyTo: noteId, ...mentionDetails(n.mentioned) }),
      },
      (tx, a) => replyToNoteTx(tx, noteId, a.userId, parsed.data, staffWhoSeeRoleTx),
    );
    if (written) sendMentionEmailsLater(written.noteId, written.mentioned);
    return written ? ok({ noteId: written.noteId }) : fail("not_found", NOTE_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}

/**
 * E02-REQ-23, 24: the author replaces their note's text. Another user's note:
 * `forbidden` with "You can only edit your own notes." and a recorded refusal.
 * Event `note.updated`; the same text records nothing.
 */
export async function editNote(actor: Actor | null, noteId: string, input: unknown): Promise<ActionResult<{ changed: boolean }>> {
  const refused = await permissionFirst<{ changed: boolean }>(actor, "note.write_own", "note.updated", { type: "note", id: noteId });
  if (refused) return refused;
  const parsed = noteSchema.safeParse(input);
  if (!parsed.success) return fail("invalid_input", "Write a note first.", fieldErrors(parsed.error));
  if (!noteIdSchema.safeParse(noteId).success) return fail("not_found", NOTE_NOT_FOUND);
  try {
    let unchanged = false;
    const edit = await withAccess<NoteEdit | null>(
      actor,
      {
        permission: "note.write_own",
        action: "note.updated",
        record: { type: "note", id: noteId },
        details: (n) => ({ applicationId: n.applicationId, ...mentionDetails(n.mentioned) }),
      },
      async (tx, a) => {
        const result = await editNoteTx(tx, noteId, a.userId, parsed.data, staffWhoSeeRoleTx);
        if (result && !result.changed) {
          unchanged = true;
          return null;
        }
        return result;
      },
    );
    if (edit) sendMentionEmailsLater(noteId, edit.mentioned);
    if (edit) return ok({ changed: true });
    return unchanged ? ok({ changed: false }) : fail("not_found", NOTE_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}
