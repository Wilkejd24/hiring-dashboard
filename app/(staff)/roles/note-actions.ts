"use server";

// Server actions for the notes on a profile and the mentions in them.

import { markMentionsSeen } from "@/data/access/mentions";
import { editNote, replyToNote, writeNote } from "@/data/access/notes";
import { errorFields } from "@/data/core/log";
import { bare, guarded, revalidateHiring, type FormState } from "../../../data/access/hiring-action-guard";
import { actor } from "@/data/access/staff-actor";

/** E02-REQ-21: the Notes card's Save note. `mentions` are the people named with "@" (Epic 16 story 7). */
export async function writeNoteAction(applicationId: string, body: string, mentions: string[] = []): Promise<FormState> {
  const who = await actor();
  const result = await guarded(() => writeNote(who, applicationId, { body, mentions }));
  if (result.ok) revalidateHiring();
  return bare(result);
}

/** Epic 16 story 7: a reply under a note. */
export async function replyToNoteAction(noteId: string, body: string, mentions: string[] = []): Promise<FormState> {
  const who = await actor();
  const result = await guarded(() => replyToNote(who, noteId, { body, mentions }));
  if (result.ok) revalidateHiring();
  return bare(result);
}

/** E02-REQ-23, 24: Save on the author's own note or reply. */
export async function editNoteAction(noteId: string, body: string, mentions: string[] = []): Promise<FormState> {
  const who = await actor();
  const result = await guarded(() => editNote(who, noteId, { body, mentions }));
  if (result.ok) revalidateHiring();
  return bare(result);
}

/** Epic 16 story 7: the profile was opened, so the user's mentions there are done. */
export async function markMentionsSeenAction(applicationId: string): Promise<void> {
  const who = await actor();
  try {
    await markMentionsSeen(who, applicationId);
  } catch (error) {
    console.error("mentions.seen_failed", errorFields(error));
  }
}
