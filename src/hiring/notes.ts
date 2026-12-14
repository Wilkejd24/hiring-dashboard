import { desc, eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import * as z from "zod";
import { NotPermittedError } from "@/src/core/errors";
import { user } from "@/src/core/schema";
import type { Tx } from "@/src/platform/db";
import { applicationIdSchema } from "./candidates";
import { appendHistoryTx } from "./history";
import * as schema from "./schema";

/**
 * Notes on an application (E02-REQ-21..24). Each operation takes an open
 * transaction and checks no app-role permission: callers reach them through
 * `src/access/notes.ts`. Only the author may edit a note (AD-20); nothing
 * deletes one. Each write appends its history entry in the same transaction (AD-15).
 */

export const NOTE_MAX_LENGTH = 10_000;
export const noteIdSchema = z.uuid();

/** Trimmed at the ends only, so line breaks inside the note are kept. */
export const noteSchema = z.object({
  body: z
    .string({ error: "Write a note first." })
    .trim()
    .min(1, { error: "Write a note first." })
    .max(NOTE_MAX_LENGTH, { error: "Keep the note under 10,000 characters." }),
});
export type NoteInput = z.infer<typeof noteSchema>;

export const NOT_AUTHOR_MESSAGE = "You can only edit your own notes.";

export type NoteItem = {
  id: string;
  authorUserId: string;
  authorName: string;
  body: string;
  createdAt: Date;
  updatedAt: Date;
  edited: boolean;
};

export type NoteWritten = { noteId: string; applicationId: string; roleId: string };

/** E02-REQ-21: a new note by `authorUserId`. Null when the application is unknown. */
export async function writeNoteTx(tx: Tx, applicationId: string, authorUserId: string, input: NoteInput): Promise<NoteWritten | null> {
  if (!applicationIdSchema.safeParse(applicationId).success) return null;
  const [app] = await tx
    .select({ id: schema.application.id, roleId: schema.application.roleId })
    .from(schema.application)
    .where(eq(schema.application.id, applicationId));
  if (!app) return null;
  const now = new Date();
  const noteId = uuidv7();
  await tx.insert(schema.note).values({ id: noteId, applicationId, authorUserId, body: input.body, createdAt: now, updatedAt: now });
  await appendHistoryTx(tx, { applicationId, actorUserId: authorUserId, kind: "note_added", subjectId: noteId });
  return { noteId, applicationId, roleId: app.roleId };
}

export type NoteEdit = { changed: boolean; noteId: string; applicationId: string };

/**
 * E02-REQ-23, 24: replaces the text of the author's own note. Another user's
 * note throws NotPermittedError (`not_author`, AD-20). The same text changes
 * nothing. Null when the note is unknown.
 */
export async function editNoteTx(tx: Tx, noteId: string, authorUserId: string, input: NoteInput): Promise<NoteEdit | null> {
  if (!noteIdSchema.safeParse(noteId).success) return null;
  const [found] = await tx.select().from(schema.note).where(eq(schema.note.id, noteId)).for("update");
  if (!found) return null;
  if (found.authorUserId !== authorUserId) throw new NotPermittedError("not_author", NOT_AUTHOR_MESSAGE);
  if (found.body === input.body) return { changed: false, noteId, applicationId: found.applicationId };
  await tx.update(schema.note).set({ body: input.body, updatedAt: new Date() }).where(eq(schema.note.id, noteId));
  await appendHistoryTx(tx, { applicationId: found.applicationId, actorUserId: authorUserId, kind: "note_edited", subjectId: noteId });
  return { changed: true, noteId, applicationId: found.applicationId };
}

/** E02-REQ-22, E02-UX-53: every note on the application, newest first, with its author's name. */
export async function listNotesTx(tx: Tx, applicationId: string): Promise<NoteItem[]> {
  const rows = await tx
    .select({
      id: schema.note.id,
      authorUserId: schema.note.authorUserId,
      authorName: user.name,
      body: schema.note.body,
      createdAt: schema.note.createdAt,
      updatedAt: schema.note.updatedAt,
    })
    .from(schema.note)
    .innerJoin(user, eq(user.id, schema.note.authorUserId))
    .where(eq(schema.note.applicationId, applicationId))
    .orderBy(desc(schema.note.createdAt), desc(schema.note.id));
  return rows.map((r) => ({ ...r, edited: r.updatedAt.getTime() > r.createdAt.getTime() }));
}
