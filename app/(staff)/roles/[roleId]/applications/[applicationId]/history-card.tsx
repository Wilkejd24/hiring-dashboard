"use client";

import { useState } from "react";
import type { HistoryItem } from "@/src/access/candidates";
import { formatChurchDate, formatDay, formatTime } from "../../../../format";
import { secondaryButton } from "../../../ui";

const FIRST_PAGE = 20;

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
function describe(h: HistoryItem, first: string): React.ReactNode {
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
    case "reopened":
      return `reopened the application${h.from ? ` (was ${h.from})` : ""}`;
    case "rating_changed":
      return h.to ? (
        <>
          rated {h.to}
          {h.from ? <span className="text-[#6d6a66]"> (was {h.from})</span> : null}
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
      return h.to ? `uploaded ${h.to}` : "uploaded a document";
    case "document_removed":
      return h.from ? `removed ${h.from}` : "removed a document";
    // Epic 4: the kinds exist from story 4.1; later stories write them.
    case "step_sent":
      return h.to ? `sent the step “${h.to}”` : "sent a step";
    case "step_submitted":
      return h.to ? `sent “${h.to}”` : "sent a step";
    case "step_reopened":
      return h.to ? `asked again for “${h.to}”` : "asked again for a step";
    case "assessment_recorded":
      return h.to ? `recorded an assessment result: ${h.to}` : "recorded an assessment result";
    case "message_sent":
      return `sent ${first} a message${h.to ? ` (${h.to})` : ""}`;
    case "message_failed":
      return `couldn't send ${first} a message${h.to ? ` (${h.to})` : ""}`;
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
          {h.from ? <span className="text-[#6d6a66]"> (was {h.from})</span> : null}
        </>
      );
    // Story 6.5: from = the checklist item, to = its new state (never report contents).
    case "safeguard_check_updated":
      return h.from && h.to ? `set ${h.from} to ${h.to}` : "updated the works-with-minors checklist";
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
function actorOf(h: HistoryItem, firstName: string, applied: boolean): string {
  if (h.actorName) return h.actorName;
  // A file with no uploader came from the applicant: the public form or a step they sent (story 4.4).
  if (h.kind === "applied" || h.kind === "step_submitted" || (h.kind === "document_added" && (applied || h.actorUserId === null))) return firstName;
  if (h.kind.startsWith("message_") || h.kind === "unarchived") return "The dashboard";
  return "Someone";
}

/** E02-REQ-32, E02-UX-61..64: newest first with date, time, actor and any reason as a quote; 20 then Show all. */
export function HistoryCard({ history, firstName, applied = false }: { history: HistoryItem[]; firstName: string; applied?: boolean }) {
  const [all, setAll] = useState(false);
  const shown = all ? history : history.slice(0, FIRST_PAGE);
  return (
    <div className="order-5 rounded-lg border border-alabaster bg-white p-5" data-testid="history-card">
      <h4>History</h4>
      <ol className="m-0 list-none p-0">
        {shown.map((h) => (
          <li key={h.id} className="grid grid-cols-[84px_1fr] gap-2.5 border-b border-alabaster py-2.5 text-sm last:border-b-0" data-testid="history-entry">
            <span className="pt-0.5 text-xs font-semibold tabular-nums text-[#6d6a66]">
              <time dateTime={h.occurredAt.toISOString()}>
                {formatDay(h.occurredAt)}
                <br />
                {formatTime(h.occurredAt)}
              </time>
            </span>
            <span>
              <b>{actorOf(h, firstName, applied)}</b> {describe(h, firstName)}
              {h.reason ? (
                <q className="mt-0.5 block whitespace-pre-wrap break-words border-l-2 border-alabaster pl-2 text-[#5e5b58]" data-testid="history-reason">
                  {h.reason}
                </q>
              ) : null}
            </span>
          </li>
        ))}
      </ol>
      {!all && history.length > FIRST_PAGE ? (
        <div className="mt-3">
          <button type="button" className={secondaryButton} onClick={() => setAll(true)}>
            Show all ({history.length})
          </button>
        </div>
      ) : null}
    </div>
  );
}
