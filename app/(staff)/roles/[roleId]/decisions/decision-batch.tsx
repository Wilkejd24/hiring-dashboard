"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { v7 as uuidv7 } from "uuid";
import type { DecisionResult, DecisionResultKind } from "@/src/access/messages";
import { fillInValues, fillTemplate, FILL_INS, unknownFillIns } from "@/src/comms/fill-ins";
import { BODY_MAX_LENGTH, decidedOutcomes, defaultDecisionTemplate, SUBJECT_MAX_LENGTH, type DecidedOutcome } from "@/src/comms/model";
import { outcomeLabel } from "@/src/hiring/model";
import { OutcomeBadge } from "../../badges";
import { CancelAllButton } from "../../held-controls";
import { sendDecisionBatchAction, type DecisionBatchActionResult } from "../../message-actions";
import { announceSaved, ErrorBox, FieldError, inputClass, primaryButton } from "../../ui";

type Recipient = { applicationId: string; personName: string; hasEmail: boolean; outcome: DecidedOutcome; unconfirmed: boolean };
type Template = { id: string; name: string; subject: string; body: string };

const CONNECTION = "Couldn't reach the dashboard. Check your connection and try again.";
const BASE = "inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-semibold";

/** What a listed row shows after Send: the server's result, or one of the screen's own (not sent). */
type RowResult = DecisionResultKind | "not_selected";

/** E05-REQ-37: each recipient's result in words (skipped ones say why). */
const RESULT_TEXT: Record<RowResult, string> = {
  sent: "Sent",
  failed: "Failed",
  sending: "Sending, not confirmed",
  scheduled: "Scheduled: goes in 5 minutes",
  cancelled: "Cancelled",
  not_selected: "Not selected",
  no_email: "Skipped: No email address",
  already_told: "Skipped: Already told",
  in_progress: "Skipped: A decision message is already sending",
  unconfirmed: "Skipped: A previous decision message wasn't confirmed. Check their profile.",
  not_in_role: "Skipped: No longer in this role",
  not_decided: "Skipped: Its outcome changed",
  id_mismatch: "Skipped: This message id doesn't match. Reload the page.",
  invalid: "Skipped",
  error: "Not sent: something went wrong",
  stopped: "Not sent: you no longer have permission to send",
};

const RESULT_CLASS: Partial<Record<RowResult, string>> = {
  sent: "border-sage bg-sage text-white",
  failed: "border-clay bg-[color-mix(in_srgb,var(--ccc-clay)_18%,white)] text-[#7d4033]",
  sending: "border-wheat bg-[color-mix(in_srgb,var(--ccc-wheat)_30%,white)] text-[#6e5d3a]",
  scheduled: "border-wheat bg-[color-mix(in_srgb,var(--ccc-wheat)_30%,white)] text-[#6e5d3a]",
};

type Fields = { subject?: string; body?: string; templateId?: string; recipients?: string };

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
}: {
  roleId: string;
  roleTitle: string;
  senderName: string;
  templates: Template[];
  recipients: Recipient[];
}) {
  // The list as the screen loaded it.
  const [recipients] = useState(loaded);
  const [messageIds] = useState(() => Object.fromEntries(recipients.map((r) => [r.applicationId, uuidv7()])));
  // E05-REQ-44: a previous decision message that was never confirmed may have arrived: it can't be ticked here.
  const sendable = (r: Recipient) => r.hasEmail && !r.unconfirmed;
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
  const [results, setResults] = useState<{ outcome: DecidedOutcome; list: DecisionResult[]; batchIds: string[] } | null>(null);
  const [sending, startSending] = useTransition();

  const chosen = templates.find((t) => t.id === templateId);
  const edited = chosen ? subject !== chosen.subject || body !== chosen.body : subject !== "" || body !== "";
  const toSend = listed.filter((r) => sendable(r) && ticked.has(r.applicationId));
  const previewable = listed.filter((r) => r.hasEmail);
  const previewed = previewable.find((r) => r.applicationId === previewFor) ?? previewable[0];
  const previewValues = previewed ? fillInValues({ personName: previewed.personName, roleTitle, senderName }) : null;
  const preview = previewValues ? { subject: fillTemplate(subject, previewValues), body: fillTemplate(body, previewValues) } : null;

  if (recipients.length === 0) {
    return (
      <div className="rounded-lg border border-alabaster bg-white px-5 py-10 text-center" data-testid="no-decisions-needed">
        <h2 className="text-xl">Everyone has been told</h2>
        <p className="mt-1 text-sm text-[#6d6a66]">No declined or hired candidate in {roleTitle} still needs a decision message.</p>
        <p className="mt-4">
          <Link href={`/roles/${roleId}`} className="font-semibold underline underline-offset-4">
            Back to {roleTitle}
          </Link>
        </p>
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
    const byId = new Map(results.list.map((r) => [r.applicationId, r]));
    // E09-REQ-16: while any message of this batch is still held, one Cancel all stops the rest.
    const heldUntil = results.list.reduce<Date | null>((latest, r) => {
      if (r.result !== "scheduled" || !r.sendAfter) return latest;
      const at = new Date(r.sendAfter);
      return latest && latest > at ? latest : at;
    }, null);
    return (
      <div className="flex flex-col gap-4">
        <div className="rounded-lg border border-alabaster bg-white p-5" data-testid="decision-results">
          <h2 className="text-xl">Results: {outcomeLabel(results.outcome)}</h2>
          {!heldUntil && cancelNote ? (
            <p role="status" className="mt-2 text-sm" data-testid="decision-cancelled">
              {cancelNote}
            </p>
          ) : null}
          {heldUntil ? (
            <div className="mt-2">
              <CancelAllButton
                batchIds={results.batchIds}
                roleId={roleId}
                sendAfter={heldUntil}
                onCancelled={(note) => {
                  setCancelNote(note);
                  setResults((prev) => (prev ? { ...prev, list: prev.list.map((r) => (r.result === "scheduled" ? { ...r, result: "cancelled" } : r)) } : prev));
                }}
              />
            </div>
          ) : null}
          <ul className="mt-2">
            {recipients
              .filter((r) => r.outcome === results.outcome)
              .map((r) => {
                const res = byId.get(r.applicationId);
                const kind: RowResult = res?.result ?? (!r.hasEmail ? "no_email" : r.unconfirmed ? "unconfirmed" : "not_selected");
                return (
                  <li key={r.applicationId} className="flex flex-wrap items-center gap-2 border-t border-alabaster py-2.5 first:border-t-0" data-testid="decision-result">
                    <Link href={`/roles/${roleId}/applications/${r.applicationId}`} className="font-bold text-espresso underline-offset-4 hover:underline">
                      {r.personName}
                    </Link>
                    <span className={`${BASE} ${RESULT_CLASS[kind] ?? "border-alabaster bg-porcelain text-espresso"}`} data-testid="decision-result-status">
                      {RESULT_TEXT[kind]}
                      {kind === "invalid" && res?.message ? `: ${res.message}` : ""}
                    </span>
                    {res?.repeated ? <span className="text-sm text-[#6d6a66]">Already sent from this screen.</span> : null}
                    {kind === "failed" ? <span className="text-sm text-[#6d6a66]">Try again from the profile.</span> : null}
                  </li>
                );
              })}
          </ul>
        </div>
        <p>
          <Link href={`/roles/${roleId}`} className="font-semibold underline underline-offset-4">
            Back to {roleTitle}
          </Link>
        </p>
      </div>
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
        <fieldset className="rounded-lg border border-alabaster bg-white p-5">
          <legend className="eyebrow px-1">Who</legend>
          <div className="flex flex-wrap gap-4 text-base">
            {outcomes.map((o) => (
              <label key={o} className="flex items-center gap-1.5">
                <input type="radio" name="decision-outcome" value={o} checked={outcome === o} disabled={sending} onChange={() => chooseOutcome(o)} />
                {outcomeLabel(o)} ({recipients.filter((r) => r.outcome === o).length})
              </label>
            ))}
          </div>
          <p className="mt-1 text-sm text-[#6d6a66]">One batch per outcome: the declined and the hired get different messages.</p>
        </fieldset>
      ) : null}
      <div className="flex flex-col gap-4 min-[760px]:grid min-[760px]:grid-cols-2 min-[760px]:items-start min-[760px]:gap-5">
        <div className="flex flex-col gap-3 rounded-lg border border-alabaster bg-white p-5" data-testid="decision-message">
          <h2 className="text-xl">Message</h2>
          <div>
            <label htmlFor="decision-template" className="eyebrow block">
              Template
            </label>
            <select id="decision-template" className={inputClass} value={templateId} disabled={sending} onChange={(e) => chooseTemplate(e.target.value)}>
              <option value="">No template</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="decision-subject" className="eyebrow block">
              Subject
            </label>
            <input
              id="decision-subject"
              className={inputClass}
              value={subject}
              maxLength={SUBJECT_MAX_LENGTH}
              disabled={sending}
              onChange={(e) => setDraft({ ...draft, subject: e.target.value })}
              aria-invalid={fields.subject ? true : undefined}
              aria-describedby={fields.subject ? "decision-subject-error" : undefined}
            />
            <FieldError id="decision-subject-error" message={fields.subject} />
          </div>
          <div>
            <label htmlFor="decision-body" className="eyebrow block">
              Message
            </label>
            <textarea
              id="decision-body"
              rows={12}
              maxLength={BODY_MAX_LENGTH}
              className={inputClass}
              value={body}
              disabled={sending}
              onChange={(e) => setDraft({ ...draft, body: e.target.value })}
              aria-invalid={fields.body ? true : undefined}
              aria-describedby={fields.body ? "decision-body-error" : "decision-fill-ins"}
            />
            <FieldError id="decision-body-error" message={fields.body} />
            <p id="decision-fill-ins" className="mt-1 text-sm text-[#6d6a66]">
              Edit once for everyone. Fill-ins are filled for each candidate: {FILL_INS.join(", ")}.
            </p>
          </div>
          {preview && previewed ? (
            <div className="rounded-md border border-alabaster bg-porcelain p-3" data-testid="decision-preview">
              <label htmlFor="decision-preview-for" className="eyebrow block">
                Preview for
              </label>
              <select id="decision-preview-for" className={inputClass} value={previewed.applicationId} onChange={(e) => setPreviewFor(e.target.value)}>
                {previewable.map((r) => (
                  <option key={r.applicationId} value={r.applicationId}>
                    {r.personName}
                  </option>
                ))}
              </select>
              <p className="mt-2 font-bold break-words" data-testid="decision-preview-subject">
                {preview.subject}
              </p>
              <p className="mt-1 whitespace-pre-wrap break-words text-base" data-testid="decision-preview-body">
                {preview.body}
              </p>
            </div>
          ) : null}
        </div>

        <div className="flex flex-col gap-3 rounded-lg border border-alabaster bg-white p-5" data-testid="decision-recipients">
          <h2 className="text-xl">{outcomeLabel(outcome)}: still need a decision message</h2>
          <ul>
            {listed.map((r) => (
              <li key={r.applicationId} className="flex flex-wrap items-center gap-2 border-t border-alabaster py-2.5 first:border-t-0" data-testid="decision-recipient">
                {sendable(r) ? (
                  <label className="flex items-center gap-2 text-base">
                    <input
                      type="checkbox"
                      checked={ticked.has(r.applicationId)}
                      disabled={sending}
                      onChange={(e) => toggle(r.applicationId, e.target.checked)}
                    />
                    <b>{r.personName}</b>
                  </label>
                ) : (
                  <b className="pl-6 text-base">{r.personName}</b>
                )}
                <OutcomeBadge outcome={r.outcome} />
                {r.hasEmail ? null : (
                  <span className="text-sm text-[#6d6a66]" data-testid="decision-no-email">
                    <span aria-hidden="true">⚠ </span>No email address
                  </span>
                )}
                {r.hasEmail && r.unconfirmed ? (
                  <span className="w-full text-sm" data-testid="decision-unconfirmed">
                    <span aria-hidden="true">⚠ </span>A previous decision message wasn&apos;t confirmed, so it can&apos;t be sent from here.{" "}
                    <Link href={`/roles/${roleId}/applications/${r.applicationId}`} className="font-semibold underline underline-offset-4">
                      Check their profile
                    </Link>
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
          {error ? <ErrorBox>{error}</ErrorBox> : null}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Link href={`/roles/${roleId}`} className="rounded-md px-3 py-1.5 text-sm font-semibold text-charcoal underline underline-offset-4 hover:decoration-2">
              Cancel
            </Link>
            <button type="submit" className={primaryButton} disabled={sending || toSend.length === 0 || subject.trim() === "" || body.trim() === ""}>
              {sending ? "Sending…" : `Send to ${toSend.length}`}
            </button>
          </div>
          {sending ? (
            <p role="status" className="text-sm text-[#6d6a66]">
              Sending… this can take a minute.
            </p>
          ) : null}
        </div>
      </div>
    </form>
  );
}
