"use client";

import type { HistoryItem } from "@/data/access/candidates";
import { formatChurchDate, formatDay, formatTime } from "@/components/formatting/format";


/** Story 3.4: "committee vote" or "consistory vote". */
const voteOf = (h: HistoryItem) => (h.voteBody ? `${h.voteBody} vote` : "vote");
/** A vote recorded on an application that was already Hired (hiring manager, 2026-12-15). */
const afterHire = (h: HistoryItem) => (h.voteAfterHire ? " (entered after the hire)" : "");

/** Story 5.5: "date=2026-12-03;decision=no" as its parts (unknown parts are left out). */
function correctionParts(value: string | null): { date?: string; decision?: string } {
  const parts: { date?: string; decision?: string } = {};
  for (const pair of (value ?? "").split(";")) {
    const [key, v] = pair.split("=");
    if ((key === "date" || key === "decision") && v) parts[key] = v;
  }
  return parts;
}

/** E05-REQ-48: "date Dec 3 → Dec 1, marked as the decision": only what changed. */
function correctionText(h: HistoryItem): string {
  const from = correctionParts(h.from);
  const to = correctionParts(h.to);
  const changes: string[] = [];
  if (from.date && to.date && from.date !== to.date) changes.push(`date ${formatChurchDate(from.date)} → ${formatChurchDate(to.date)}`);
  if (from.decision && to.decision && from.decision !== to.decision) changes.push(to.decision === "yes" ? "marked as the decision" : "no longer marked as the decision");
  return changes.length > 0 ? `corrected a logged contact: ${changes.join(", ")}` : "corrected a logged contact";
}

/** E02-UX-62, 63: what each history entry says. Notes and writeups never repeat their text; documents show the file name. */
export function describe(h: HistoryItem, first: string): React.ReactNode {
  const at = h.from ? ` at ${h.from}` : "";
  switch (h.kind) {
    case "added":
      return `added ${first} to ${h.to ?? "the first stage"}`;
    case "imported":
      return `imported ${first} into ${h.to ?? "the first stage"}`;
    case "applied":
      return "applied";
    case "stage_changed":
      return `moved to ${h.to}`;
    case "declined":
      return `declined ${first}${at}`;
    case "withdrew":
      return `recorded a withdrawal${at}`;
    case "hired":
      return `recorded the hire${at}`;
    case "no_message":
      return "recorded: Declined. No message sent, by choice";
    case "reopened":
      return `reopened the application${h.from ? ` (was ${h.from})` : ""}`;
    case "rating_changed":
      return h.to ? (
        <>
          rated {h.to}
          {h.from ? <span className="text-text-muted"> (was {h.from})</span> : null}
          {afterHire(h)}
        </>
      ) : (
        `cleared rating${h.from ? ` (was ${h.from})` : ""}`
      );
    case "note_added":
      return "wrote a note";
    case "note_edited":
      return "edited a note";
    case "document_added":
      if (h.from) return h.replacedResume ? `replaced the resume (${h.from}) with ${h.to}` : `replaced ${h.from} with ${h.to}`;
      return h.to ? `uploaded ${h.to}` : "uploaded a document";
    case "document_removed":
      if (h.erasedDocument) return "erased a document for good";
      return h.from ? `removed ${h.from}` : "removed a document";
    // Epic 4: the kinds exist from story 4.1; later stories write them.
    case "step_sent":
      return h.to ? `sent the step “${h.to}”` : "sent a step";
    case "step_submitted":
      // With a staff actor it was added for the candidate.
      if (h.actorUserId) return `${h.from === "corrected" ? "corrected" : "added"} ${h.to ? `“${h.to}”` : "a step"} for ${first}`;
      return h.to ? `sent “${h.to}”` : "sent a step";
    case "step_reopened":
      return h.to ? `asked again for “${h.to}”` : "asked again for a step";
    case "assessment_recorded":
      return h.to ? `recorded an assessment result: ${h.to}` : "recorded an assessment result";
    case "message_sent":
      return `sent ${first} a message${h.to ? ` (${h.to})` : ""}`;
    case "message_failed":
      return `${h.from === "unreachable" ? "couldn't confirm" : "couldn't send"} ${first} a message${h.to ? ` (${h.to})` : ""}`;
    case "message_cancelled":
      return `cancelled a message to ${first}${h.to ? ` (${h.to})` : ""}`;
    case "contact_logged":
      return `logged a contact${h.to ? ` (${h.to})` : ""}`;
    case "contact_corrected":
      return correctionText(h);
    // Epic 3 (AD-30): entries hold no writeup or feedback text.
    case "writeup_updated":
      return "updated the writeup";
    case "writeup_drafted_ai":
      return "saved the writeup (drafted with AI)";
    case "shared":
      return `shared ${first} on a link`;
    case "unshared":
      return `removed ${first} from a link`;
    case "committee_feedback_added":
      return h.from === "edited" ? "edited committee feedback" : "added committee feedback";
    case "vote_recorded":
      return `recorded the ${voteOf(h)}${h.to ? `: ${h.to}` : ""}${afterHire(h)}`;
    case "vote_corrected":
      return (
        <>
          corrected the {voteOf(h)}
          {h.to ? `: ${h.to}` : ""}
          {h.from ? <span className="text-text-muted"> (was {h.from})</span> : null}
        </>
      );
    // Story 6.5: from = the checklist item, to = its new state (never report contents).
    case "safeguard_check_updated":
      return h.from && h.to ? `set ${h.from} to ${h.to}` : "updated the works-with-minors checklist";
    // Epic 8 story 8.1: the start date set with Hired, and later moved (from and to are calendar dates).
    case "start_date_set":
      return h.to ? `set the start date to ${formatChurchDate(h.to)}` : "set the start date";
    case "start_date_changed":
      return h.to ? (
        <>
          moved the start date to {formatChurchDate(h.to)}
          {h.from ? <span className="text-text-muted"> (was {formatChurchDate(h.from)})</span> : null}
        </>
      ) : (
        "moved the start date"
      );
    case "onboarding_details_corrected":
      return "corrected their details";
    // Story 6.11: the person (all their applications) was archived or unarchived.
    case "archived":
      return `archived ${first}`;
    case "unarchived":
      return h.to === "new_application" ? `unarchived ${first} (a new application came in)` : `unarchived ${first}`;
    default:
      return h.kind;
  }
}

/**
 * Who an entry names. A null actor is the applicant for their own application,
 * its files from the public form (origin Applied) and a step they sent; "The dashboard" for a failed
 * email; otherwise "Someone".
 */
export function actorOf(h: HistoryItem, firstName: string, applied: boolean): string {
  if (h.actorName) return h.actorName;
  // A file with no uploader came from the applicant: the public form or a step they sent (story 4.4).
  if (h.kind === "applied" || h.kind === "step_submitted" || (h.kind === "document_added" && (applied || h.actorUserId === null))) return firstName;
  if (h.kind.startsWith("message_") || h.kind === "unarchived") return "The dashboard";
  return "Someone";
}

/** E07-REQ-35: one change (a move, a rating, a document, a step, a vote, feedback, the writeup, a share…) in the timeline. */
export function HistoryEntryRow({ h, firstName, applied }: { h: HistoryItem; firstName: string; applied: boolean }) {
  return (
    <li className="grid grid-cols-[84px_1fr] gap-2.5 border-b border-divider py-2.5 text-sm last:border-b-0" data-testid="history-entry">
      <span className="pt-0.5 text-xs font-semibold tabular-nums text-text-muted">
        <time dateTime={h.occurredAt.toISOString()}>
          {formatDay(h.occurredAt)}
          <br />
          {formatTime(h.occurredAt)}
        </time>
      </span>
      <span>
        <b>{actorOf(h, firstName, applied)}</b> {describe(h, firstName)}
        {h.reason ? (
          <q className="mt-0.5 block whitespace-pre-wrap break-words border-l-2 border-divider pl-2 text-text-muted" data-testid="history-reason">
            {h.reason}
          </q>
        ) : null}
      </span>
    </li>
  );
}
