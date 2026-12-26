"use client";

// The profile's Committee card: both votes and the committee feedback.

import { Card } from "@/components/display/card";
import { useState } from "react";
import type { ApplicationVotes, FeedbackItem } from "@/data/access/candidates";
import { voteBodies, voteBodyLabel, voteOutcomeLabel, type VoteBody } from "@/data/hiring/vote-model";
import { type ApplicationOutcome } from "@/data/hiring/model";
import type { Stage } from "@/data/hiring/setup-definition";
import { formatChurchDate, formatDay } from "@/components/formatting/format";
import { secondaryButton } from "@/components/controls/styles";
import { OfferedMoveButton } from "@/components/candidate/offered-move-button";
import { type Candidate } from "@/components/candidate/move-wording";
import { FeedbackDialog } from "./feedback-dialog";
import { VoteDialog } from "./vote-dialog";
import { offerFor, voteFollowUp, type Saved } from "./vote-next-steps";
import { VoteRow } from "./vote-row";

/**
 * E03-REQ-37..50 (story 3.4): the Committee card, after the Writeup. Both
 * votes with their dates, notes and any correction, then the committee
 * feedback, newest first. Everyone who views the profile reads it;
 * `canFeedback` (`committee_feedback.manage`) adds Add and Edit, `canVote`
 * (`vote.record`) adds Record and Correct. After a vote is saved, a status
 * line offers the matching move (E03-REQ-47), which opens the Move dialog
 * prefilled; the vote itself never moves the application.
 */
export function CommitteeCard({
  applicationId,
  feedback,
  votes,
  outcome,
  canFeedback,
  canVote,
  canMove,
  candidate,
  stages,
  currentStageId,
}: {
  applicationId: string;
  feedback: FeedbackItem[];
  votes: ApplicationVotes;
  outcome: ApplicationOutcome | null;
  canFeedback: boolean;
  canVote: boolean;
  canMove: boolean;
  candidate: Candidate;
  stages: Stage[];
  currentStageId: string;
  /** Labels of the works-with-minors items not yet complete (null when the role has no checklist): a blocked hire. */
}) {
  const [voting, setVoting] = useState<VoteBody | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [addingFeedback, setAddingFeedback] = useState(false);
  const [editingFeedback, setEditingFeedback] = useState<FeedbackItem | null>(null);

  // E03-REQ-49: no vote on a Declined or Withdrew application. A Hired one still takes votes, so the
  // record can be completed after the hire; they show as "entered after the hire".
  const ended = outcome === "declined" || outcome === "withdrew";
  const mayVote = (body: VoteBody) => {
    if (!canVote || ended) return false;
    // E03-REQ-44: the consistory votes after a Recommended committee vote.
    if (body === "consistory" && votes.committee?.outcome !== "recommended") return false;
    return true;
  };

  const offer = saved && canMove && !saved.followed ? offerFor(saved, outcome, stages, currentStageId) : null;
  const offerReason = saved ? `${voteBodyLabel(saved.body)} vote: ${voteOutcomeLabel(saved.outcome)} (${formatChurchDate(saved.decidedOn)}).` : "";

  return (
    <Card title="Committee" data-testid="committee-card">
      <h5 className="eyebrow mt-3">Votes</h5>
      <ul className="mt-1">
        {voteBodies.map((body) => (
          <VoteRow
            key={body}
            body={body}
            current={votes[body]}
            earlier={votes.entries.filter((v) => v.body === body).slice(1)}
            onVote={mayVote(body) ? () => setVoting(body) : null}
            hint={body === "consistory" && canVote && !ended && votes.committee?.outcome !== "recommended" ? "After a Recommended committee vote." : null}
          />
        ))}
      </ul>
      {ended && canVote ? (
        <p className="mt-1 text-sm text-text-muted" data-testid="votes-ended">
          This application has ended, so no vote can be recorded on it.
        </p>
      ) : null}
      {saved ? (
        <div role="status" className="mt-2 flex flex-wrap items-center gap-2 rounded-md bg-porcelain px-3 py-2 text-sm" data-testid="vote-saved">
          <span>
            {voteBodyLabel(saved.body)} vote saved: <b>{voteOutcomeLabel(saved.outcome)}</b>.{" "}
            {saved.followed ? saved.followed : offer ? "Nothing else has changed. Next step:" : "Nothing else has changed."}
          </span>
          {offer ? <OfferedMoveButton key={`${saved.body}:${saved.outcome}`} candidate={candidate} offer={offer} reason={offerReason} /> : null}
        </div>
      ) : null}

      <div className="mt-4 flex items-center justify-between gap-2">
        <h5 className="eyebrow">Committee feedback</h5>
        {canFeedback ? (
          <button type="button" className={secondaryButton} onClick={() => setAddingFeedback(true)}>
            Add feedback
          </button>
        ) : null}
      </div>
      {feedback.length === 0 ? (
        <p className="mt-2 text-sm text-text-muted" data-testid="feedback-empty">
          No committee feedback yet.
        </p>
      ) : (
        <ul className="mt-1">
          {feedback.map((f) => (
            <li key={f.id} className="border-t border-divider py-3 first:border-t-0" data-testid="feedback-entry">
              <div className="flex flex-wrap items-center gap-x-1 text-[13px] font-semibold text-text-muted">
                <b className="text-charcoal" data-testid="feedback-source">
                  {f.source}
                </b>
                <span data-testid="feedback-date">· {formatChurchDate(f.receivedOn)}</span>
                {canFeedback ? (
                  <button
                    type="button"
                    className="ml-1 px-1 text-[13px] font-semibold text-charcoal underline underline-offset-4"
                    onClick={() => setEditingFeedback(f)}
                  >
                    Edit
                  </button>
                ) : null}
              </div>
              <p className="mt-1 whitespace-pre-wrap break-words text-base" data-testid="feedback-body">
                {f.body}
              </p>
              <p className="mt-1 text-xs font-semibold text-text-muted" data-testid="feedback-recorded">
                Recorded by {f.recordedByName}
                {f.edited ? ` · edited by ${f.updatedByName} ${formatDay(f.updatedAt)}` : ""}
              </p>
            </li>
          ))}
        </ul>
      )}

      {voting ? (
        <VoteDialog
          key={voting}
          applicationId={applicationId}
          body={voting}
          current={votes[voting]}
          follow={voteFollowUp(voting, outcome, canMove, stages, currentStageId)}
          onClose={() => setVoting(null)}
          onSaved={(v) => {
            setVoting(null);
            setSaved(v);
          }}
        />
      ) : null}
      {addingFeedback || editingFeedback ? (
        <FeedbackDialog
          key={editingFeedback?.id ?? "new"}
          applicationId={applicationId}
          entry={editingFeedback}
          onClose={() => {
            setAddingFeedback(false);
            setEditingFeedback(null);
          }}
        />
      ) : null}
    </Card>
  );
}
