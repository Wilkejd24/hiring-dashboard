import { desc, eq, inArray } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import * as z from "zod";
import { NotPermittedError } from "@/data/core/errors";
import { user } from "@/data/core/schema";
import type { Tx } from "@/data/platform/db";
import { applicationIdSchema } from "./candidates";
import { appendHistoryTx } from "./history";
import { mentionsName, type Mentionable } from "./mention-text";
import { addMentionsTx } from "./mentions";
import * as schema from "./schema";

/**
 * Notes on an application (E02-REQ-21..24). Each operation takes an open
 * transaction and checks no app-role permission: callers reach them through
 * `data/access/notes.ts`. Only the author may edit a note (AD-20); nothing
 * deletes one. Each write appends its history entry in the same transaction (AD-15).
 */

export const NOTE_MAX_LENGTH = 10_000;
export const noteIdSchema = z.uuid();

/** Trimmed at the ends only, so line breaks inside the note are kept. */
export const noteSchema = z.object({
  /** Epic 16 story 7: the people named with "@"; checked against who may see the role. */
  mentions: z.array(z.uuid()).max(50).optional(),
  body: z
    .string({ error: "Write a note first." })
    .trim()
    .min(1, { error: "Write a note first." })
    .max(NOTE_MAX_LENGTH, { error: "Keep the note under 10,000 characters." }),
});
export type NoteInput = z.infer<typeof noteSchema>;

export const NOT_AUTHOR_MESSAGE = "You can only edit your own notes.";

export type { NoteItem, NoteThread } from "./note-threads";
import type { NoteItem } from "./note-threads";

export type NoteWritten = { noteId: string; applicationId: string; roleId: string; mentioned: string[] };

export const MENTION_REFUSED_RULE = "mention_not_allowed";
export const MENTION_REFUSED_MESSAGE = "Someone you mentioned can't see this role. Remove their name and save again.";

/**
 * Who a save newly names: ids sent whose "@name" is in the text and was not in
 * the text before. Never the author. Anyone who can't see the role is refused.
 */
async function newMentionsTx(tx: Tx, roleId: string, authorUserId: string, input: NoteInput, previousBody: string, allowedFor: MentionableFor): Promise<string[]> {
  const wanted = [...new Set(input.mentions ?? [])].filter((id) => id !== authorUserId);
  if (wanted.length === 0) return [];
  const people = new Map((await allowedFor(tx, roleId)).map((p) => [p.userId, p.name]));
  const known = await tx.select({ userId: user.id, name: user.name }).from(user).where(inArray(user.id, wanted));
  const nameOf = new Map(known.map((u) => [u.userId, u.name]));
  const added = wanted.filter((id) => {
    const name = nameOf.get(id);
    // An unknown id is refused below; a name no longer in the text, or there before, notifies nobody.
    return name === undefined || (mentionsName(input.body, name) && !mentionsName(previousBody, name));
  });
  if (added.some((id) => !people.has(id))) throw new NotPermittedError(MENTION_REFUSED_RULE, MENTION_REFUSED_MESSAGE);
  return added;
}

/** Who may be named on a role: passed in by the access layer, which owns the rule. */
export type MentionableFor = (tx: Tx, roleId: string) => Promise<Mentionable[]>;

/**
 * E02-REQ-21: a new note by `authorUserId`, or a reply when `parentId` is a
 * note of the application (never a reply to a reply). Null when unknown.
 */
export async function writeNoteTx(
  tx: Tx,
  applicationId: string,
  authorUserId: string,
  input: NoteInput,
  mentionable: MentionableFor,
  parentId: string | null = null,
): Promise<NoteWritten | null> {
  if (!applicationIdSchema.safeParse(applicationId).success) return null;
  const [app] = await tx
    .select({ id: schema.application.id, roleId: schema.application.roleId })
    .from(schema.application)
    .where(eq(schema.application.id, applicationId));
  if (!app) return null;
  const added = await newMentionsTx(tx, app.roleId, authorUserId, input, "", mentionable);
  const now = new Date();
  const noteId = uuidv7();
  await tx.insert(schema.note).values({ id: noteId, applicationId, parentId, authorUserId, body: input.body, createdAt: now, updatedAt: now });
  const mentioned = await addMentionsTx(tx, noteId, applicationId, added);
  await appendHistoryTx(tx, { applicationId, actorUserId: authorUserId, kind: "note_added", subjectId: noteId });
  return { noteId, applicationId, roleId: app.roleId, mentioned };
}

/** Epic 16 story 7: a reply under a note. Null when the note is unknown or is itself a reply. */
export async function replyToNoteTx(tx: Tx, noteId: string, authorUserId: string, input: NoteInput, mentionable: MentionableFor): Promise<NoteWritten | null> {
  if (!noteIdSchema.safeParse(noteId).success) return null;
  const [parent] = await tx.select({ applicationId: schema.note.applicationId, parentId: schema.note.parentId }).from(schema.note).where(eq(schema.note.id, noteId));
  if (!parent || parent.parentId) return null;
  return writeNoteTx(tx, parent.applicationId, authorUserId, input, mentionable, noteId);
}

export type NoteEdit = { changed: boolean; noteId: string; applicationId: string; mentioned: string[] };

/**
 * E02-REQ-23, 24: replaces the text of the author's own note or reply. Another
 * user's throws NotPermittedError (`not_author`, AD-20). The same text changes
 * nothing. Only people newly named are returned. Null when the note is unknown.
 */
export async function editNoteTx(tx: Tx, noteId: string, authorUserId: string, input: NoteInput, mentionable: MentionableFor): Promise<NoteEdit | null> {
  if (!noteIdSchema.safeParse(noteId).success) return null;
  const [found] = await tx.select().from(schema.note).where(eq(schema.note.id, noteId)).for("update");
  if (!found) return null;
  if (found.authorUserId !== authorUserId) throw new NotPermittedError("not_author", NOT_AUTHOR_MESSAGE);
  if (found.body === input.body) return { changed: false, noteId, applicationId: found.applicationId, mentioned: [] };
  const [app] = await tx.select({ roleId: schema.application.roleId }).from(schema.application).where(eq(schema.application.id, found.applicationId));
  const added = await newMentionsTx(tx, app.roleId, authorUserId, input, found.body, mentionable);
  await tx.update(schema.note).set({ body: input.body, updatedAt: new Date() }).where(eq(schema.note.id, noteId));
  const mentioned = await addMentionsTx(tx, noteId, found.applicationId, added);
  await appendHistoryTx(tx, { applicationId: found.applicationId, actorUserId: authorUserId, kind: "note_edited", subjectId: noteId });
  return { changed: true, noteId, applicationId: found.applicationId, mentioned };
}

/** E02-REQ-22, E02-UX-53: every note on the application, newest first, with its author's name. */
export async function listNotesTx(tx: Tx, applicationId: string): Promise<NoteItem[]> {
  const rows = await tx
    .select({
      id: schema.note.id,
      authorUserId: schema.note.authorUserId,
      authorName: user.name,
      body: schema.note.body,
      parentId: schema.note.parentId,
      createdAt: schema.note.createdAt,
      updatedAt: schema.note.updatedAt,
    })
    .from(schema.note)
    .innerJoin(user, eq(user.id, schema.note.authorUserId))
    .where(eq(schema.note.applicationId, applicationId))
    .orderBy(desc(schema.note.createdAt), desc(schema.note.id));
  return rows.map((r) => ({ ...r, edited: r.updatedAt.getTime() > r.createdAt.getTime() }));
}
