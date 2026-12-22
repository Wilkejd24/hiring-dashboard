/** A note or reply as the profile lists it (E02-REQ-22; replies: Epic 16 story 7). Pure: client code uses it too. */
export type NoteItem = {
  id: string;
  authorUserId: string;
  authorName: string;
  body: string;
  createdAt: Date;
  updatedAt: Date;
  edited: boolean;
  /** The note this one replies to; null for a note. */
  parentId: string | null;
};

export type NoteThread = NoteItem & { replies: NoteItem[] };

/** Notes in the order given, each with its replies oldest first. */
export function noteThreads(notes: readonly NoteItem[]): NoteThread[] {
  return notes
    .filter((n) => !n.parentId)
    .map((n) => ({ ...n, replies: notes.filter((r) => r.parentId === n.id).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id)) }));
}
