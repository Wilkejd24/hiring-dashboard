import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { person, user } from "@/src/core/schema";
import { CANDIDATE_VIEWERS } from "@/src/identity/permissions";
import type { Tx } from "@/src/platform/db";
import * as schema from "./schema";

/**
 * Mentions in notes and replies (Epic 16 story 7). Each operation takes an open
 * transaction and checks no permission: callers reach them through
 * `src/access/notes.ts`, which also applies the limited-role rule.
 */

/** Records the mentions not yet on this note; returns the people newly added. */
export async function addMentionsTx(tx: Tx, noteId: string, applicationId: string, userIds: readonly string[]): Promise<string[]> {
  if (userIds.length === 0) return [];
  const added = await tx
    .insert(schema.noteMention)
    .values(userIds.map((userId) => ({ noteId, userId, applicationId })))
    .onConflictDoNothing()
    .returning({ userId: schema.noteMention.userId });
  return added.map((a) => a.userId);
}

export type MentionItem = {
  noteId: string;
  applicationId: string;
  roleId: string;
  roleTitle: string;
  candidateName: string;
  authorName: string;
  createdAt: Date;
};

/** The person's unopened mentions on records still in use, newest first. */
export async function unseenMentionsTx(tx: Tx, userId: string): Promise<MentionItem[]> {
  return tx
    .select({
      noteId: schema.noteMention.noteId,
      applicationId: schema.noteMention.applicationId,
      roleId: schema.role.id,
      roleTitle: schema.role.title,
      candidateName: person.name,
      authorName: user.name,
      createdAt: schema.noteMention.createdAt,
    })
    .from(schema.noteMention)
    .innerJoin(schema.note, eq(schema.note.id, schema.noteMention.noteId))
    .innerJoin(user, eq(user.id, schema.note.authorUserId))
    .innerJoin(schema.application, eq(schema.application.id, schema.noteMention.applicationId))
    .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId))
    .innerJoin(person, eq(person.id, schema.application.personId))
    .where(and(eq(schema.noteMention.userId, userId), isNull(schema.noteMention.seenAt), isNull(person.archivedAt)))
    .orderBy(desc(schema.noteMention.createdAt), desc(schema.noteMention.noteId));
}

/** Marks the person's mentions on this candidate as opened; the number marked. */
export async function markMentionsSeenTx(tx: Tx, userId: string, applicationId: string, now: Date = new Date()): Promise<number> {
  const marked = await tx
    .update(schema.noteMention)
    .set({ seenAt: now })
    .where(and(eq(schema.noteMention.userId, userId), eq(schema.noteMention.applicationId, applicationId), isNull(schema.noteMention.seenAt)))
    .returning({ noteId: schema.noteMention.noteId });
  return marked.length;
}

export type MentionEmailFacts = {
  applicationId: string;
  roleId: string;
  roleTitle: string;
  candidateName: string;
  authorName: string;
  /** Active, may view candidates, and mention emails on. */
  recipients: { userId: string; email: string }[];
};

/** What the email says and who may still want it. Never the note's text. */
export async function mentionEmailFactsTx(tx: Tx, noteId: string, userIds: readonly string[]): Promise<MentionEmailFacts | null> {
  const [found] = await tx
    .select({ applicationId: schema.application.id, roleId: schema.role.id, roleTitle: schema.role.title, candidateName: person.name, authorName: user.name })
    .from(schema.note)
    .innerJoin(user, eq(user.id, schema.note.authorUserId))
    .innerJoin(schema.application, eq(schema.application.id, schema.note.applicationId))
    .innerJoin(schema.role, eq(schema.role.id, schema.application.roleId))
    .innerJoin(person, eq(person.id, schema.application.personId))
    .where(eq(schema.note.id, noteId));
  if (!found) return null;
  const recipients = await tx
    .select({ userId: user.id, email: user.email })
    .from(user)
    .where(and(inArray(user.id, [...userIds]), eq(user.active, true), inArray(user.appRole, CANDIDATE_VIEWERS), eq(user.mentionEmails, true)));
  return { ...found, recipients };
}
