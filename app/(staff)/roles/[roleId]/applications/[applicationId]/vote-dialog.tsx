"use client";

// The dialog that records or corrects a committee or consistory vote.

import { useState, useTransition } from "react";
import { churchDate } from "@/data/core/church-date";
import {
  VOTE_CORRECTION_REASON_MAX,
  VOTE_NOTE_MAX,
  VOTE_OUTCOMES_BY_BODY,
  voteBodyLabel,
  voteOutcomeLabel,
  type VoteBody,
  type VoteOutcome,
} from "@/data/hiring/vote-model";
import { formatChurchDate } from "@/components/formatting/format";
import { recordVoteAction, type VoteResult } from "../../../committee-actions";
import { announceSaved } from "@/components/display/saved-message";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { inputClass, primaryButton, textButton } from "@/components/controls/styles";
import { useUnsavedGuard, useChanged } from "@/components/unsaved-work/leaving";
import { startDateRange } from "@/data/hiring/start-date";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";
import { runFollowUp, type FollowPlan } from "./vote-follow-up";
import { VoteFollowUpFields } from "./vote-follow-up-fields";
import type { FollowUp, Saved, VoteItem } from "./vote-next-steps";

type VoteFields = { outcome?: string; decidedOn?: string; note?: string; correctionReason?: string };

/** E03-REQ-42..46, 50: outcome, date (today in Chicago by default), optional note; a correction also needs a reason. */
export function VoteDialog({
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
  // E07-REQ-44..47: the follow-up box is ticked by default.
  const [alsoMove, setAlsoMove] = useState(true);
  const [alsoHire, setAlsoHire] = useState(true);
  const [hireReason, setHireReason] = useState<string | null>(null);
  // Epic 8 story 8.1 (E08-REQ-01): a hire needs its start date.
  const [startDate, setStartDate] = useState("");
  const [startRange] = useState(() => startDateRange());
  const hireText = hireReason ?? `Consistory vote: Approved (${formatChurchDate(decidedOn)}).`;
  const moveWanted = !correcting && outcome === "recommended" && follow.stage !== null && alsoMove;
  const hireOffered = !correcting && outcome === "approved" && follow.canHire;
  const hireWanted = hireOffered && alsoHire;
  // After the vote is saved but its follow-up fails: the vote stays recorded; only the follow-up (fixed when the vote
  // saved, since the page refreshes under the dialog) is tried again.
  const [pendingFollow, setPendingFollow] = useState<{ saved: Saved; plan: FollowPlan; error: string } | null>(null);

  const changed = useChanged({ outcome, decidedOn, note: note.trim(), correctionReason: correctionReason.trim(), alsoMove, alsoHire, hireReason, startDate });
  useUnsavedGuard(changed && pendingFollow === null && !saving, "Discard this unsaved vote?");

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

  function retryFollowUp() {
    if (!pendingFollow) return;
    const { saved, plan } = pendingFollow;
    startSaving(async () => {
      const failed = await runFollowUp(applicationId, plan);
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
        setError(COULD_NOT_SAVE);
        return;
      }
      if (result.ok) {
        announceSaved(`${label} vote saved`);
        const saved: Saved = { body: result.data.body, outcome: result.data.outcome, decidedOn: result.data.decidedOn, corrected: result.data.corrected };
        // E07-REQ-47: the vote is its own recorded action; the move or hire is a second one.
        const plan = planFor(saved);
        const failed = await runFollowUp(applicationId, plan);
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
          <p className="text-sm text-text-muted">
            The current vote stays in the history. Nothing moves until you choose the next step.
          </p>
        ) : (
          <p className="text-sm text-text-muted">Recording a vote doesn&apos;t move the candidate.</p>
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
            <p id={`${id}-reason-hint`} className="mt-1 text-sm text-text-muted">
              Required.
            </p>
            <FieldError id={`${id}-reason-error`} message={fields.correctionReason} />
          </div>
        ) : null}
        <VoteFollowUpFields
          id={id}
          correcting={correcting}
          outcome={outcome}
          follow={follow}
          saving={saving}
          alsoMove={alsoMove}
          setAlsoMove={setAlsoMove}
          hireOffered={hireOffered}
          alsoHire={alsoHire}
          setAlsoHire={setAlsoHire}
          hireText={hireText}
          setHireReason={setHireReason}
          startRange={startRange}
          startDate={startDate}
          setStartDate={setStartDate}
        />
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
