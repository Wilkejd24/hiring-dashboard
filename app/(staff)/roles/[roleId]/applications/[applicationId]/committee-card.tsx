"use client";

import { useState, useTransition } from "react";
import type { ApplicationVotes, FeedbackItem } from "@/src/access/candidates";
import { churchDate } from "@/src/core/church-date";
import {
  FEEDBACK_BODY_MAX,
  FEEDBACK_SOURCE_MAX,
  VOTE_CORRECTION_REASON_MAX,
  VOTE_NOTE_MAX,
  VOTE_OUTCOMES_BY_BODY,
  voteBodies,
  voteBodyLabel,
  voteOutcomeLabel,
  type ApplicationOutcome,
  type VoteBody,
  type VoteOutcome,
} from "@/src/hiring/model";
import type { Stage } from "@/src/hiring/setup-definition";
import { formatChurchDate, formatDay } from "../../../../format";
import { editFeedbackAction, moveAction, recordFeedbackAction, recordVoteAction, type FormState, type MoveKind, type VoteResult } from "../../../actions";
import { announceSaved, Dialog, ErrorBox, FieldError, inputClass, primaryButton, secondaryButton, textButton } from "../../../ui";
import { startDateRange } from "@/src/hiring/start-date";
import { announceDecision, announceStageMove } from "./messages-card";
import { OfferedMoveButton, type Candidate, type OfferedMove } from "./move-menu";

type MoveInput = { kind: MoveKind; stageId?: string; reason: string; startDate?: string };
type FollowPlan = { move: MoveInput; done: string; what: string };

const CONNECTION = "Couldn't save. Check your connection and try again.";
/** E03-REQ-47: the stage a Recommended committee vote offers to move to, when the role has it. */
const CONSISTORY_STAGE = "consistory vote";

type VoteItem = ApplicationVotes["entries"][number];
type Saved = { body: VoteBody; outcome: VoteOutcome; decidedOn: string; corrected: boolean; followed?: string };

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
  checklistOpen,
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
  checklistOpen: string[] | null;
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
    <div className="rounded-lg border border-alabaster bg-white p-5" data-testid="committee-card">
      <h4>Committee</h4>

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
        <p className="mt-1 text-sm text-[#6d6a66]" data-testid="votes-ended">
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
        <p className="mt-2 text-sm text-[#6d6a66]" data-testid="feedback-empty">
          No committee feedback yet.
        </p>
      ) : (
        <ul className="mt-1">
          {feedback.map((f) => (
            <li key={f.id} className="border-t border-alabaster py-3 first:border-t-0" data-testid="feedback-entry">
              <div className="flex flex-wrap items-center gap-x-1 text-[13px] font-semibold text-[#6d6a66]">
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
              <p className="mt-1 text-xs font-semibold text-[#6d6a66]" data-testid="feedback-recorded">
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
          follow={voteFollowUp(voting, outcome, canMove, stages, currentStageId, checklistOpen)}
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
    </div>
  );
}

/**
 * E03-REQ-47: the next step a first vote offers (a correction offers none):
 * Recommended → move to "Consistory vote", only when the current stage comes
 * before it in the application's own stages (never backwards); Approved →
 * Record hire, unless already Hired; Declined → Decline, only with no outcome.
 */
function offerFor(saved: Saved, outcome: ApplicationOutcome | null, stages: Stage[], currentStageId: string): OfferedMove | null {
  if (saved.corrected) return null;
  if (saved.outcome === "approved") return outcome === null ? { kind: "hire" } : null;
  if (saved.outcome === "declined") return outcome === null ? { kind: "decline" } : null;
  if (outcome !== null) return null;
  const target = stages.findIndex((s) => s.name.trim().toLowerCase() === CONSISTORY_STAGE);
  const current = stages.findIndex((s) => s.id === currentStageId);
  return target >= 0 && current >= 0 && current < target ? { kind: "stage", stage: stages[target] } : null;
}

function VoteRow({
  body,
  current,
  earlier,
  onVote,
  hint,
}: {
  body: VoteBody;
  current: VoteItem | null;
  earlier: VoteItem[];
  onVote: (() => void) | null;
  hint: string | null;
}) {
  return (
    <li className="border-t border-alabaster py-2.5 first:border-t-0" data-testid={`vote-${body}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-base">
          <b>{voteBodyLabel(body)} vote</b>{" "}
          {current ? (
            <span data-testid={`vote-${body}-current`}>
              {voteOutcomeLabel(current.outcome)} · {formatChurchDate(current.decidedOn)}
            </span>
          ) : (
            <span className="text-[#6d6a66]" data-testid={`vote-${body}-none`}>
              No vote yet
            </span>
          )}
        </span>
        {onVote ? (
          <button type="button" className={secondaryButton} onClick={onVote}>
            {current ? "Correct…" : "Record…"}
          </button>
        ) : null}
      </div>
      {!current && hint ? <p className="mt-0.5 text-sm text-[#6d6a66]">{hint}</p> : null}
      {current ? (
        <p className="mt-0.5 text-xs font-semibold text-[#6d6a66]">
          Recorded by {current.recordedByName} {formatDay(current.recordedAt)}
          {current.correctionReason ? " · correction" : ""}
          {current.enteredAfterHire ? <span data-testid={`vote-${body}-after-hire`}> · entered after the hire</span> : null}
        </p>
      ) : null}
      {current?.note ? (
        <q className="mt-1 block whitespace-pre-wrap break-words border-l-2 border-alabaster pl-2 text-sm text-[#5e5b58]" data-testid={`vote-${body}-note`}>
          {current.note}
        </q>
      ) : null}
      {current?.correctionReason ? (
        <p className="mt-1 text-sm" data-testid={`vote-${body}-reason`}>
          <span className="eyebrow">Reason for correction</span>{" "}
          <q className="whitespace-pre-wrap break-words">{current.correctionReason}</q>
        </p>
      ) : null}
      {earlier.length > 0 ? (
        <details className="mt-1 text-sm">
          <summary className="cursor-pointer text-[13px] font-semibold text-charcoal">Earlier entries ({earlier.length})</summary>
          <ul className="mt-1">
            {earlier.map((v) => (
              <li key={v.id} className="py-1 text-[#5e5b58]" data-testid={`vote-${body}-earlier`}>
                {voteOutcomeLabel(v.outcome)} · {formatChurchDate(v.decidedOn)} · recorded by {v.recordedByName} {formatDay(v.recordedAt)}
                {v.enteredAfterHire ? " · entered after the hire" : ""}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </li>
  );
}

/** What recording a first vote can finish in the same dialog (E07-REQ-44..46); a correction offers nothing (E07-REQ-49). */
type FollowUp = { stage: Stage | null; canHire: boolean; hireBlocked: string | null };

function voteFollowUp(
  body: VoteBody,
  outcome: ApplicationOutcome | null,
  canMove: boolean,
  stages: Stage[],
  currentStageId: string,
  checklistOpen: string[] | null,
): FollowUp {
  if (!canMove || outcome !== null) return { stage: null, canHire: false, hireBlocked: null };
  const target = stages.findIndex((s) => s.name.trim().toLowerCase() === CONSISTORY_STAGE);
  const current = stages.findIndex((s) => s.id === currentStageId);
  return {
    stage: body === "committee" && target >= 0 && current >= 0 && current < target ? stages[target] : null,
    canHire: body === "consistory",
    hireBlocked: checklistOpen && checklistOpen.length > 0 ? `Not yet: ${checklistOpen.join(", ")} still open.` : null,
  };
}

type VoteFields = { outcome?: string; decidedOn?: string; note?: string; correctionReason?: string };

/** E03-REQ-42..46, 50: outcome, date (today in Chicago by default), optional note; a correction also needs a reason. */
function VoteDialog({
  applicationId,
  body,
  current,
  follow,
  onClose,
  onSaved,
}: {
  applicationId: string;
  body: VoteBody;
  current: VoteItem | null;
  follow: FollowUp;
  onClose: () => void;
  onSaved: (vote: Saved) => void;
}) {
  // Today in Chicago when the dialog opens; the server's check is the authority.
  const [today] = useState(() => churchDate(new Date()));
  const [outcome, setOutcome] = useState<VoteOutcome | "">(current?.outcome ?? "");
  const [decidedOn, setDecidedOn] = useState(current?.decidedOn ?? today);
  const [note, setNote] = useState(current?.note ?? "");
  const [correctionReason, setCorrectionReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<VoteFields>({});
  const [saving, startSaving] = useTransition();
  const correcting = current !== null;
  const label = voteBodyLabel(body);
  // E07-REQ-44..47: the follow-up box is ticked by default; a hire the checklist blocks is unticked and disabled.
  const [alsoMove, setAlsoMove] = useState(true);
  const [alsoHire, setAlsoHire] = useState(true);
  const [hireReason, setHireReason] = useState<string | null>(null);
  // Epic 8 story 8.1 (E08-REQ-01): a hire needs its start date.
  const [startDate, setStartDate] = useState("");
  const [startRange] = useState(() => startDateRange());
  const hireText = hireReason ?? `Consistory vote: Approved (${formatChurchDate(decidedOn)}).`;
  const moveWanted = !correcting && outcome === "recommended" && follow.stage !== null && alsoMove;
  const hireOffered = !correcting && outcome === "approved" && follow.canHire;
  const hireWanted = hireOffered && !follow.hireBlocked && alsoHire;
  // After the vote is saved but its follow-up fails: the vote stays recorded; only the follow-up (fixed when the vote
  // saved, since the page refreshes under the dialog) is tried again.
  const [pendingFollow, setPendingFollow] = useState<{ saved: Saved; plan: FollowPlan; error: string } | null>(null);

  /** The move or hire this vote asked for, fixed at the moment the vote saves. */
  function planFor(saved: Saved): FollowPlan | null {
    if (hireWanted) return { move: { kind: "hire", reason: hireText.trim(), startDate }, done: "Hire recorded.", what: "The hire" };
    if (moveWanted && follow.stage) {
      return {
        move: { kind: "stage", stageId: follow.stage.id, reason: `Committee vote: Recommended (${formatChurchDate(saved.decidedOn)}).` },
        done: `Moved to ${follow.stage.name}.`,
        what: `The move to ${follow.stage.name}`,
      };
    }
    return null;
  }

  async function runFollowUp(plan: FollowPlan | null): Promise<string | null> {
    if (!plan) return null;
    try {
      const result = await moveAction(applicationId, plan.move);
      if (result?.ok) {
        if (plan.move.kind === "hire") announceDecision(applicationId, "hired");
        else if (plan.move.kind === "stage" && plan.move.stageId) announceStageMove(applicationId, plan.move.stageId);
        return null;
      }
      if (!result) return CONNECTION;
      return result.error.message || Object.values(result.error.fields ?? {}).join(" ") || CONNECTION;
    } catch {
      return CONNECTION;
    }
  }

  function retryFollowUp() {
    if (!pendingFollow) return;
    const { saved, plan } = pendingFollow;
    startSaving(async () => {
      const failed = await runFollowUp(plan);
      if (failed) setPendingFollow({ saved, plan, error: failed });
      else onSaved({ ...saved, followed: plan.done });
    });
  }

  const id = `vote-${body}`;

  function save() {
    setError(null);
    setFields({});
    startSaving(async () => {
      let result: VoteResult;
      try {
        result = await recordVoteAction(applicationId, { body, outcome, decidedOn, note, correctionReason });
      } catch {
        setError(CONNECTION);
        return;
      }
      if (result.ok) {
        announceSaved(`${label} vote saved`);
        const saved: Saved = { body: result.data.body, outcome: result.data.outcome, decidedOn: result.data.decidedOn, corrected: result.data.corrected };
        // E07-REQ-47: the vote is its own recorded action; the move or hire is a second one.
        const plan = planFor(saved);
        const failed = await runFollowUp(plan);
        if (failed && plan) setPendingFollow({ saved, plan, error: failed });
        else onSaved({ ...saved, followed: plan?.done });
      } else {
        const f: VoteFields = result.error.fields ?? {};
        setFields(f);
        setError(f.outcome || f.decidedOn || f.note || f.correctionReason ? null : result.error.message);
      }
    });
  }

  const ready = outcome !== "" && decidedOn !== "" && (!correcting || correctionReason.trim() !== "") && !(hireWanted && (hireText.trim() === "" || startDate === ""));

  if (pendingFollow) {
    return (
      <Dialog open onClose={() => (saving ? undefined : onSaved(pendingFollow.saved))} title={`${label} vote recorded`} testId="vote-dialog">
        <p className="text-base" data-testid="vote-followup-failed">
          The vote was recorded. {pendingFollow.plan.what} was not.
        </p>
        <div className="mt-3">
          <ErrorBox>{pendingFollow.error}</ErrorBox>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className={textButton} disabled={saving} onClick={() => onSaved(pendingFollow.saved)}>
            Close
          </button>
          <button type="button" className={primaryButton} disabled={saving} onClick={retryFollowUp}>
            {saving ? "Trying again…" : "Try again"}
          </button>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog open onClose={() => (saving ? undefined : onClose())} title={correcting ? `Correct the ${body} vote` : `Record the ${body} vote`} testId="vote-dialog">
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!saving && ready) save();
        }}
        noValidate
      >
        {correcting ? (
          <p className="text-sm text-[#6d6a66]">
            The current vote stays in the history. Nothing moves until you choose the next step.
          </p>
        ) : (
          <p className="text-sm text-[#6d6a66]">Recording a vote doesn&apos;t move the candidate.</p>
        )}
        <fieldset>
          <legend id={`${id}-outcome-label`} className="eyebrow">
            Outcome
          </legend>
          <div
            role="radiogroup"
            aria-labelledby={`${id}-outcome-label`}
            aria-invalid={fields.outcome ? true : undefined}
            aria-describedby={fields.outcome ? `${id}-outcome-error` : undefined}
            className="mt-1 flex flex-col gap-1 text-base"
          >
            {VOTE_OUTCOMES_BY_BODY[body].map((o) => (
              <label key={o} className="flex items-center gap-1.5">
                <input type="radio" name={`${id}-outcome`} value={o} checked={outcome === o} disabled={saving} onChange={() => setOutcome(o)} />
                {voteOutcomeLabel(o)}
              </label>
            ))}
          </div>
          <FieldError id={`${id}-outcome-error`} message={fields.outcome} />
        </fieldset>
        <div>
          <label htmlFor={`${id}-date`} className="eyebrow block">
            Date of the vote
          </label>
          <input
            id={`${id}-date`}
            type="date"
            className={inputClass}
            value={decidedOn}
            max={today}
            required
            disabled={saving}
            onChange={(e) => setDecidedOn(e.target.value)}
            aria-invalid={fields.decidedOn ? true : undefined}
            aria-describedby={fields.decidedOn ? `${id}-date-error` : undefined}
          />
          <FieldError id={`${id}-date-error`} message={fields.decidedOn} />
        </div>
        <div>
          <label htmlFor={`${id}-note`} className="eyebrow block">
            Note (optional)
          </label>
          <textarea
            id={`${id}-note`}
            rows={3}
            maxLength={VOTE_NOTE_MAX}
            className={inputClass}
            value={note}
            disabled={saving}
            onChange={(e) => setNote(e.target.value)}
            aria-invalid={fields.note ? true : undefined}
            aria-describedby={fields.note ? `${id}-note-error` : undefined}
          />
          <FieldError id={`${id}-note-error`} message={fields.note} />
        </div>
        {correcting ? (
          <div>
            <label htmlFor={`${id}-reason`} className="eyebrow block">
              Reason for the correction
            </label>
            <textarea
              id={`${id}-reason`}
              rows={2}
              maxLength={VOTE_CORRECTION_REASON_MAX}
              className={inputClass}
              value={correctionReason}
              disabled={saving}
              onChange={(e) => setCorrectionReason(e.target.value)}
              aria-invalid={fields.correctionReason ? true : undefined}
              aria-describedby={fields.correctionReason ? `${id}-reason-error` : `${id}-reason-hint`}
            />
            <p id={`${id}-reason-hint`} className="mt-1 text-sm text-[#6d6a66]">
              Required.
            </p>
            <FieldError id={`${id}-reason-error`} message={fields.correctionReason} />
          </div>
        ) : null}
        {!correcting && outcome === "recommended" && follow.stage ? (
          <label className="flex items-center gap-1.5 text-base" data-testid="also-move">
            <input type="checkbox" checked={alsoMove} disabled={saving} onChange={(e) => setAlsoMove(e.target.checked)} />
            Also move to {follow.stage.name}
          </label>
        ) : null}
        {hireOffered ? (
          <div data-testid="also-hire">
            <label className="flex items-center gap-1.5 text-base">
              <input
                type="checkbox"
                checked={alsoHire && !follow.hireBlocked}
                disabled={saving || follow.hireBlocked !== null}
                onChange={(e) => setAlsoHire(e.target.checked)}
              />
              Also record the hire
            </label>
            {follow.hireBlocked ? (
              <p className="mt-1 text-sm text-[#6d6a66]" data-testid="also-hire-blocked">
                {follow.hireBlocked} The hire can&apos;t be recorded until the checklist is complete.
              </p>
            ) : alsoHire ? (
              <div className="mt-2">
                <label htmlFor={`${id}-hire-reason`} className="eyebrow block">
                  Reason for the hire
                </label>
                <textarea id={`${id}-hire-reason`} rows={2} className={inputClass} value={hireText} disabled={saving} onChange={(e) => setHireReason(e.target.value)} />
                <label htmlFor={`${id}-start-date`} className="eyebrow mt-2 block">
                  Start date
                </label>
                <input id={`${id}-start-date`} type="date" min={startRange.min} max={startRange.max} className={`${inputClass} sm:w-56`} value={startDate} disabled={saving} onChange={(e) => setStartDate(e.target.value)} />
              </div>
            ) : null}
          </div>
        ) : null}
        {error ? <ErrorBox>{error}</ErrorBox> : null}
        <div className="flex justify-end gap-2">
          <button type="button" className={textButton} disabled={saving} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primaryButton} disabled={saving || !ready}>
            {saving ? "Saving…" : correcting ? "Save correction" : "Save vote"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

type FeedbackFields = { receivedOn?: string; source?: string; body?: string };

/** E03-REQ-37, 39..41: the date it was received, who it came from and what they said. */
function FeedbackDialog({ applicationId, entry, onClose }: { applicationId: string; entry: FeedbackItem | null; onClose: () => void }) {
  const [today] = useState(() => churchDate(new Date()));
  const [receivedOn, setReceivedOn] = useState(entry?.receivedOn ?? today);
  const [source, setSource] = useState(entry?.source ?? "");
  const [body, setBody] = useState(entry?.body ?? "");
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<FeedbackFields>({});
  const [saving, startSaving] = useTransition();

  function save() {
    setError(null);
    setFields({});
    startSaving(async () => {
      let result: FormState;
      try {
        const input = { receivedOn, source, body };
        result = entry ? await editFeedbackAction(entry.id, input) : await recordFeedbackAction(applicationId, input);
      } catch {
        setError(CONNECTION);
        return;
      }
      if (result?.ok) {
        onClose();
        announceSaved("Committee feedback saved");
      } else if (result) {
        const f: FeedbackFields = result.error.fields ?? {};
        setFields(f);
        setError(f.receivedOn || f.source || f.body ? null : result.error.message);
      }
    });
  }

  const ready = receivedOn !== "" && source.trim() !== "" && body.trim() !== "";

  return (
    <Dialog open onClose={() => (saving ? undefined : onClose())} title={entry ? "Edit committee feedback" : "Add committee feedback"} testId="feedback-dialog">
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!saving && ready) save();
        }}
        noValidate
      >
        <p className="text-sm text-[#6d6a66]">Staff only. Never shown on a committee link.</p>
        <div>
          <label htmlFor="feedback-date" className="eyebrow block">
            Received on
          </label>
          <input
            id="feedback-date"
            type="date"
            className={inputClass}
            value={receivedOn}
            max={today}
            required
            disabled={saving}
            onChange={(e) => setReceivedOn(e.target.value)}
            aria-invalid={fields.receivedOn ? true : undefined}
            aria-describedby={fields.receivedOn ? "feedback-date-error" : undefined}
          />
          <FieldError id="feedback-date-error" message={fields.receivedOn} />
        </div>
        <div>
          <label htmlFor="feedback-source" className="eyebrow block">
            From
          </label>
          <input
            id="feedback-source"
            type="text"
            className={inputClass}
            value={source}
            maxLength={FEEDBACK_SOURCE_MAX}
            placeholder="For example, Personnel committee chair"
            disabled={saving}
            onChange={(e) => setSource(e.target.value)}
            aria-invalid={fields.source ? true : undefined}
            aria-describedby={fields.source ? "feedback-source-error" : undefined}
          />
          <FieldError id="feedback-source-error" message={fields.source} />
        </div>
        <div>
          <label htmlFor="feedback-body" className="eyebrow block">
            What they said
          </label>
          <textarea
            id="feedback-body"
            rows={6}
            maxLength={FEEDBACK_BODY_MAX}
            className={inputClass}
            value={body}
            disabled={saving}
            onChange={(e) => setBody(e.target.value)}
            aria-invalid={fields.body ? true : undefined}
            aria-describedby={fields.body ? "feedback-body-error" : undefined}
          />
          <FieldError id="feedback-body-error" message={fields.body} />
        </div>
        {error ? <ErrorBox>{error}</ErrorBox> : null}
        <div className="flex justify-end gap-2">
          <button type="button" className={textButton} disabled={saving} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primaryButton} disabled={saving || !ready}>
            {saving ? "Saving…" : "Save feedback"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
