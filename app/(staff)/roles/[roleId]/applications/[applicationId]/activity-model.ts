import type { HistoryItem, NoteItem } from "@/data/access/candidates";
import type { ContactItem, MessageItem, ReplyItem } from "@/data/access/messages";
import { noteThreads, type NoteThread } from "@/data/hiring/note-threads";
import { churchDate } from "@/data/comms/model";

/**
 * Story 10 (E07-REQ-35, 36): the Activity tab's one list. A note, a message and
 * a logged contact each show once, as their own row; the history rows that
 * only repeat them (a note written or edited, a message sent or failed, a
 * contact logged) are left out. Everything else in the history is a change.
 */
export type ActivityEntry =
  | { type: "note"; day: string; at: number; note: NoteThread }
  | { type: "message"; day: string; at: number; message: MessageItem }
  | { type: "reply"; day: string; at: number; reply: ReplyItem }
  | { type: "contact"; day: string; at: number; contact: ContactItem }
  | { type: "change"; day: string; at: number; history: HistoryItem };

export type ActivityFilter = "all" | "notes" | "messages" | "changes";

/**
 * History kinds shown by their own row (the note, the message, the logged contact), so not again as a change.
 * A kind is only left out while its own rows exist: a failure that never became a message row stays a change.
 */
function shownAsOwnRow(h: HistoryItem, own: { notes: NoteItem[]; messages: MessageItem[]; contacts: ContactItem[] }): boolean {
  switch (h.kind) {
    case "note_added":
    case "note_edited":
      return own.notes.length > 0;
    case "message_sent":
      return own.messages.some((m) => m.status === "sent");
    case "message_failed":
      return own.messages.some((m) => m.status !== "sent");
    case "message_cancelled":
      return own.messages.some((m) => m.status === "cancelled");
    case "contact_logged":
      return own.contacts.length > 0;
    default:
      return false;
  }
}

/** Newest first by church date; the same day, the later recorded first (E05-REQ-29). */
export function buildActivity(input: { notes: NoteItem[]; messages: MessageItem[]; contacts: ContactItem[]; history: HistoryItem[]; replies?: ReplyItem[] }): ActivityEntry[] {
  const all: ActivityEntry[] = [
    ...noteThreads(input.notes).map((note): ActivityEntry => ({ type: "note", day: churchDate(note.createdAt), at: note.createdAt.getTime(), note })),
    ...input.messages.map((message): ActivityEntry => {
      const when = message.sentAt ?? message.createdAt;
      return { type: "message", day: churchDate(when), at: when.getTime(), message };
    }),
    ...(input.replies ?? []).map((reply): ActivityEntry => ({ type: "reply", day: churchDate(reply.receivedAt), at: reply.receivedAt.getTime(), reply })),
    ...input.contacts.map((contact): ActivityEntry => ({ type: "contact", day: contact.contactedOn, at: contact.createdAt.getTime(), contact })),
    ...input.history
      .filter((h) => !shownAsOwnRow(h, input))
      .map((history): ActivityEntry => ({ type: "change", day: churchDate(history.occurredAt), at: history.occurredAt.getTime(), history })),
  ];
  return all.sort((a, b) => (a.day === b.day ? b.at - a.at : a.day < b.day ? 1 : -1));
}

export function matchesFilter(e: ActivityEntry, filter: ActivityFilter): boolean {
  if (filter === "all") return true;
  if (filter === "notes") return e.type === "note";
  if (filter === "messages") return e.type === "message" || e.type === "reply" || e.type === "contact";
  return e.type === "change";
}
