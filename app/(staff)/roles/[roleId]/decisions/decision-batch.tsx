"use client";

import Link from "@/components/controls/link";
import { useState, useTransition } from "react";
import { v7 as uuidv7 } from "uuid";
import { fillInValues, fillTemplate, unknownFillIns } from "@/data/comms/fill-ins";
import { decidedOutcomes, defaultDecisionTemplate, type DecidedOutcome } from "@/data/comms/model";
import { outcomeLabel } from "@/data/hiring/model";
import { sendDecisionBatchAction, type DecisionBatchActionResult } from "../../message-actions";
import { announceSaved } from "@/components/display/saved-message";
import { useUnsavedGuard, useChanged } from "@/components/unsaved-work/leaving";
import { sendable, type Fields, type Recipient, type Template } from "./decision-batch-model";
import { DecisionMessageCard } from "./decision-message-card";
import { DecisionRecipientList } from "./decision-recipient-list";
import { DecisionResults, type SentResults } from "./decision-results";
import { NoMessageConfirm } from "./no-message-confirm";
import { CONNECTION } from "@/components/forms/connection-error";

const draftFor = (templates: Template[], outcome: DecidedOutcome) => {
  const t = defaultDecisionTemplate(templates, outcome);
  return { templateId: t?.id ?? "", subject: t?.subject ?? "", body: t?.body ?? "" };
};

/**
 * E05-UJ-4, E05-REQ-34..37: one batch per outcome (the Declined and the Hired
 * are told different things). One decision template, its subject and body
 * edited once for everyone (fill-ins stay in braces and are filled for each
 * recipient on the server), a tick per recipient, a preview for any one of
 * them, then Send to n. Only ticked recipients with an email address are
 * sent; one with an unconfirmed decision message can't be ticked (E05-REQ-44)
 * and points to their profile. With the outcome's default template retired
 * or renamed, the draft starts with no template and empty (E05-REQ-45). Each recipient's message id is made when the screen loads, so a
 * second Send (a double click, another tab) sends no one twice.
 */
export function DecisionBatch({
  roleId,
  roleTitle,
  senderName,
  templates,
  recipients: loaded,
  byChoice,
}: {
  roleId: string;
  roleTitle: string;
  senderName: string;
  templates: Template[];
  recipients: Recipient[];
  /** Already chosen to be sent nothing. */
  byChoice: number;
}) {
  // The list as the screen loaded it, less anyone chosen here to be sent nothing.
  const [recipients, setRecipients] = useState(loaded);
  const [settled, setSettled] = useState(0);
  const [confirming, setConfirming] = useState<Recipient[] | null>(null);
  const [messageIds] = useState(() => Object.fromEntries(recipients.map((r) => [r.applicationId, uuidv7()])));
  const [ticked, setTicked] = useState(() => new Set(recipients.filter(sendable).map((r) => r.applicationId)));
  const outcomes = decidedOutcomes.filter((o) => recipients.some((r) => r.outcome === o));
  const [outcome, setOutcome] = useState<DecidedOutcome>(outcomes[0] ?? "declined");
  const [draft, setDraft] = useState(() => draftFor(templates, outcome));
  const { templateId, subject, body } = draft;
  const listed = recipients.filter((r) => r.outcome === outcome);
  const [previewFor, setPreviewFor] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Fields>({});
  const [cancelNote, setCancelNote] = useState<string | null>(null);
  const [results, setResults] = useState<SentResults | null>(null);
  const [sending, startSending] = useTransition();

  const chosen = templates.find((t) => t.id === templateId);
  const edited = chosen ? subject !== chosen.subject || body !== chosen.body : subject !== "" || body !== "";
  const picksChanged = useChanged([...ticked].sort());
  useUnsavedGuard((edited || picksChanged) && results === null && !sending, "Discard your unsaved message?");
  const toSend = listed.filter((r) => sendable(r) && ticked.has(r.applicationId));
  const previewable = listed.filter((r) => r.hasEmail);
  const previewed = previewable.find((r) => r.applicationId === previewFor) ?? previewable[0];
  const previewValues = previewed ? fillInValues({ personName: previewed.personName, roleTitle, senderName }) : null;
  const preview = previewValues ? { subject: fillTemplate(subject, previewValues), body: fillTemplate(body, previewValues) } : null;

  function settle(doneIds: string[]) {
    const left = recipients.filter((r) => !doneIds.includes(r.applicationId));
    setRecipients(left);
    setSettled((n) => n + doneIds.length);
    // The other outcome's message, never the declined one, if no declined candidate is left.
    if (!left.some((r) => r.outcome === outcome) && left.length > 0) {
      setOutcome(left[0].outcome);
      setDraft(draftFor(templates, left[0].outcome));
    }
  }
  const confirm = confirming ? <NoMessageConfirm picked={confirming} onClose={() => setConfirming(null)} onDone={settle} /> : null;

  if (recipients.length === 0) {
    const untold = byChoice + settled > 0;
    return (
      <div className="rounded-(--radius-lg) border border-border bg-surface px-5 py-10 text-center" data-testid="no-decisions-needed">
        <h2 className="text-lg">{untold ? "Nobody left to tell" : "Everyone has been told"}</h2>
        <p className="mt-1 text-sm text-text-muted">No declined or hired candidate in {roleTitle} still needs a decision message.</p>
        <p className="mt-4">
          <Link href={`/roles/${roleId}`} className="font-semibold text-accent no-underline hover:underline hover:decoration-2 hover:underline-offset-4">
            Back to {roleTitle}
          </Link>
        </p>
        {confirm}
      </div>
    );
  }

  const keepEdits = () => !edited || window.confirm("Replace your changes with this template?");

  function chooseOutcome(next: DecidedOutcome) {
    if (next === outcome || !keepEdits()) return;
    setOutcome(next);
    setDraft(draftFor(templates, next));
    setPreviewFor("");
    setFields({});
    setError(null);
  }

  function chooseTemplate(next: string) {
    if (!keepEdits()) return;
    const t = templates.find((x) => x.id === next);
    setDraft({ templateId: next, subject: t?.subject ?? "", body: t?.body ?? "" });
    setFields({});
    setError(null);
  }

  function toggle(id: string, on: boolean) {
    setTicked((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function send() {
    setError(null);
    setFields({});
    // E05-REQ-36: an unknown fill-in is refused before anything is sent (the server checks too).
    for (const [field, text] of [["subject", subject], ["body", body]] as const) {
      const unknown = unknownFillIns(text);
      if (unknown.length > 0) {
        setFields({ [field]: `Replace ${unknown.join(", ")} before sending.` });
        return;
      }
    }
    const sentOutcome = outcome;
    startSending(async () => {
      let result: DecisionBatchActionResult;
      try {
        result = await sendDecisionBatchAction(roleId, {
          outcome: sentOutcome,
          templateId: templateId || null,
          subject,
          body,
          recipients: toSend.map((r) => ({ applicationId: r.applicationId, messageId: messageIds[r.applicationId] })),
        });
      } catch {
        setError(CONNECTION);
        return;
      }
      if (result.ok) {
        setResults({ outcome: sentOutcome, list: result.data.results, batchIds: result.data.batchIds });
        const sent = result.data.results.filter((r) => r.result === "sent").length;
        const held = result.data.results.filter((r) => r.result === "scheduled").length;
        announceSaved(held > 0 ? `${held} decision ${held === 1 ? "message" : "messages"} scheduled` : `${sent} decision ${sent === 1 ? "message" : "messages"} sent`);
      } else {
        const f: Fields = result.error.fields ?? {};
        setFields(f);
        setError(f.subject || f.body ? null : (f.templateId ?? result.error.message));
      }
    });
  }

  if (results) {
    return (
      <DecisionResults
        results={results}
        setResults={setResults}
        cancelNote={cancelNote}
        setCancelNote={setCancelNote}
        recipients={recipients}
        roleId={roleId}
        roleTitle={roleTitle}
      />
    );
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!sending && toSend.length > 0 && subject.trim() && body.trim()) send();
      }}
    >
      {outcomes.length > 1 ? (
        <fieldset className="rounded-(--radius-lg) border border-border bg-surface p-5 shadow-card max-[759px]:p-4">
          <legend className="eyebrow px-1">Who</legend>
          <div className="flex flex-wrap gap-4 text-sm">
            {outcomes.map((o) => (
              <label key={o} className="flex items-center gap-1.5">
                <input type="radio" name="decision-outcome" value={o} checked={outcome === o} disabled={sending} onChange={() => chooseOutcome(o)} />
                {outcomeLabel(o)} ({recipients.filter((r) => r.outcome === o).length})
              </label>
            ))}
          </div>
          <p className="mt-1 text-sm text-text-muted">One batch per outcome: the declined and the hired get different messages.</p>
        </fieldset>
      ) : null}
      <div className="flex flex-col gap-4 min-[760px]:grid min-[760px]:grid-cols-2 min-[760px]:items-start min-[760px]:gap-5">
        <DecisionMessageCard
          templates={templates}
          draft={draft}
          setDraft={setDraft}
          onTemplate={chooseTemplate}
          fields={fields}
          sending={sending}
          preview={preview}
          previewed={previewed}
          previewable={previewable}
          onPreviewFor={setPreviewFor}
        />

        <DecisionRecipientList
          roleId={roleId}
          outcome={outcome}
          listed={listed}
          ticked={ticked}
          toggle={toggle}
          sending={sending}
          error={error}
          toSend={toSend}
          subject={subject}
          body={body}
          onNothing={setConfirming}
        />
      </div>
      {confirm}
    </form>
  );
}
