"use client";

import { Card } from "@/components/display/card";
import { useEffect, useState } from "react";
import type { HistoryItem, NoteItem, StepView } from "@/data/access/candidates";
import type { ContactItem, MessageItem, ReplyItem } from "@/data/access/messages";
import { mayDiscard } from "@/components/unsaved-work/leaving";
import { secondaryButton } from "@/components/controls/styles";
import { buildActivity, matchesFilter, type ActivityEntry, type ActivityFilter } from "./activity-model";
import { HistoryEntryRow } from "./history-card";
import { ContactRow } from "./contact-row";
import { LogContactDialog } from "./log-contact-dialog";
import { MessageRow } from "./message-row";
import { ReplyRow } from "./reply-row";
import { NoteRow } from "./notes-card";
import type { Mentionable } from "@/data/hiring/mention-text";

const FIRST_PAGE = 20;
const FILTERS: { id: ActivityFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "notes", label: "Notes" },
  { id: "messages", label: "Messages" },
  { id: "changes", label: "Changes" },
];

/** The step a never-confirmed link message opened: the waiting step sent closest to when the message was made. */
function stepOfLink(message: MessageItem, steps: StepView[]): string | null {
  if (message.kind !== "step_sent") return null;
  const near = steps.filter((v) => v.state === "sent" && v.sentAt && Math.abs(v.sentAt.getTime() - message.createdAt.getTime()) < 10 * 60 * 1000);
  // Only when it is clear which step the link opened.
  return near.length === 1 ? near[0].step.id : null;
}

/**
 * Story 10 (E07-REQ-35..43): the Activity tab. One list, newest first, with
 * All, Notes, Messages and Changes. Each event shows once. Log contact sits at
 * the top for users with `message.send`; Edit stays on a note for its author.
 */
function pinScheduled(entries: ActivityEntry[]): ActivityEntry[] {
  const due = (e: ActivityEntry) => (e.type === "message" && e.message.status === "scheduled" && e.message.scheduledFor ? e.message.scheduledFor.getTime() : null);
  const pinned = entries.filter((e) => due(e) !== null).sort((a, b) => due(a)! - due(b)!);
  return [...pinned, ...entries.filter((e) => due(e) === null)];
}

export function ActivityTimeline({
  applicationId,
  firstName,
  applied,
  currentUserId,
  people,
  focusNoteId,
  isAdmin,
  notes,
  messages,
  contacts,
  replies,
  history,
  steps,
  canSend,
  canSteps,
  email,
  canWriteNotes,
  hasOutcome,
  canSendWelcome,
}: {
  applicationId: string;
  firstName: string;
  applied: boolean;
  currentUserId: string;
  /** Who "@" offers in replies and edits. */
  people: Mentionable[];
  /** Epic 16 story 7: a mention's link names the note or reply to show. */
  focusNoteId?: string;
  isAdmin: boolean;
  notes: NoteItem[];
  messages: MessageItem[];
  contacts: ContactItem[];
  replies: ReplyItem[];
  history: HistoryItem[];
  steps: StepView[];
  canSend: boolean;
  /** `candidate_step.manage`: may send a new step email. */
  canSteps: boolean;
  email: string | null;
  canWriteNotes: boolean;
  hasOutcome: boolean;
  /** `onboarding.manage`, an onboarding that isn't cancelled, an email address: Send a new welcome may be offered. */
  canSendWelcome: boolean;
}) {
  const [filter, setFilter] = useState<ActivityFilter>("all");
  // A mention's link may point past the first page.
  const [all, setAll] = useState(Boolean(focusNoteId));
  useEffect(() => {
    if (focusNoteId) document.getElementById(`note-${focusNoteId}`)?.scrollIntoView({ block: "center" });
  }, [focusNoteId]);
  const [logging, setLogging] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  // Epic 16: messages set to send later (waiting or held) lead the list, soonest first.
  const entries = pinScheduled(buildActivity({ notes, messages, contacts, history, replies }).filter((e) => matchesFilter(e, filter)));
  // A failed welcome offers a new one only while it is the latest welcome-kind message (a later one may have gone out).
  const latestWelcome = messages.filter((m) => m.kind === "welcome" || m.kind === "welcome_reminder").sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0]?.id;
  const shown = all ? entries : entries.slice(0, FIRST_PAGE);
  return (
    <Card data-testid="activity">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="Show" className="flex gap-1 overflow-x-auto" data-testid="activity-filters">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filter === f.id}
              onClick={() => {
                if (!mayDiscard("Discard your unsaved note?")) return;
                setEditing(null);
                setFilter(f.id);
                setAll(false);
              }}
              className={`min-h-9 shrink-0 rounded-full border px-3 py-1.5 text-sm font-semibold max-[759px]:min-h-11 ${
                filter === f.id ? "border-brand bg-accent-soft text-accent-soft-text" : "border-border-strong bg-surface text-text hover:bg-surface-subtle"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        {canSend ? (
          <button type="button" className={secondaryButton} onClick={() => setLogging(true)}>
            Log contact
          </button>
        ) : null}
      </div>
      {filter !== "all" && filter !== "messages" ? null : !email ? (
        <p className="mt-2 text-sm text-text-muted" data-testid="messages-no-email">
          {firstName} has no email address, so messages can&apos;t be sent.
        </p>
      ) : !canSend ? (
        <p className="mt-2 text-sm text-text-muted" data-testid="messages-not-sender">
          Only hiring managers and admins send messages.
        </p>
      ) : null}
      {entries.length === 0 ? (
        <p className="mt-3 text-sm text-text-muted" data-testid="activity-empty">
          Nothing here yet.
        </p>
      ) : (
        <ul className="m-0 mt-2 list-none p-0" data-testid="activity-list">
          {shown.map((e) => {
            switch (e.type) {
              case "note":
                return (
                  <NoteRow
                    key={`note:${e.note.id}`}
                    thread={e.note}
                    currentUserId={currentUserId}
                    canWrite={canWriteNotes}
                    people={people}
                    editing={editing}
                    setEditing={setEditing}
                  />
                );
              case "message":
                return (
                  <MessageRow
                    key={`message:${e.message.id}`}
                    message={e.message}
                    canSend={canSend}
                    firstName={firstName}
                    applicationId={applicationId}
                    canNewWelcome={canSendWelcome && e.message.id === latestWelcome}
                    renewStepId={canSteps && email ? stepOfLink(e.message, steps) : null}
                  />
                );
              case "reply":
                return <ReplyRow key={`reply:${e.reply.id}`} reply={e.reply} />;
              case "contact":
                return <ContactRow key={`contact:${e.contact.id}`} contact={e.contact} canCorrect={canSend && (e.contact.loggedBy === currentUserId || isAdmin)} />;
              case "change":
                return <HistoryEntryRow key={`change:${e.history.id}`} h={e.history} firstName={firstName} applied={applied} />;
            }
          })}
        </ul>
      )}
      {!all && entries.length > FIRST_PAGE ? (
        <div className="mt-3">
          <button type="button" className={secondaryButton} onClick={() => setAll(true)}>
            Show all {entries.length}
          </button>
        </div>
      ) : null}
      {canSend ? (
        <LogContactDialog key={logging ? "log-open" : "log-closed"} open={logging} onClose={() => setLogging(false)} applicationId={applicationId} hasOutcome={hasOutcome} />
      ) : null}
    </Card>
  );
}
