"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { v7 as uuidv7 } from "uuid";
import type { DecisionResult, DecisionResultKind } from "@/src/access/messages";
import { fillInValues, fillTemplate, FILL_INS, unknownFillIns } from "@/src/comms/fill-ins";
import { BODY_MAX_LENGTH, SUBJECT_MAX_LENGTH } from "@/src/comms/model";
import type { ApplicationOutcome } from "@/src/hiring/model";
import { OutcomeBadge } from "../../badges";
import { sendDecisionBatchAction, type DecisionBatchActionResult } from "../../message-actions";
import { announceSaved, ErrorBox, FieldError, inputClass, primaryButton } from "../../ui";

type Recipient = { applicationId: string; personName: string; hasEmail: boolean; outcome: ApplicationOutcome };
type Template = { id: string; name: string; subject: string; body: string };

const CONNECTION = "Couldn't reach the dashboard. Check your connection and try again.";
const BASE = "inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-semibold";

/** E05-REQ-37: each recipient's result in words (skipped ones say why). */
const RESULT_TEXT: Record<DecisionResultKind, string> = {
  sent: "Sent",
  failed: "Failed",
  sending: "Sending, not confirmed",
  not_selected: "Not selected",
  no_email: "Skipped: No email address",
  already_told: "Skipped: Already told",
  in_progress: "Skipped: A decision message is already sending",
  not_in_role: "Skipped: No longer in this role",
  not_decided: "Skipped: No longer declined or hired",
  invalid: "Skipped",
  error: "Not sent: something went wrong",
  stopped: "Not sent: you no longer have permission to send",
};

const RESULT_CLASS: Partial<Record<DecisionResultKind, string>> = {
  sent: "border-sage bg-sage text-white",
  failed: "border-clay bg-[color-mix(in_srgb,var(--ccc-clay)_18%,white)] text-[#7d4033]",
  sending: "border-wheat bg-[color-mix(in_srgb,var(--ccc-wheat)_30%,white)] text-[#6e5d3a]",
};

type Fields = { subject?: string; body?: string; templateId?: string; recipients?: string };

/**
 * E05-UJ-4, E05-REQ-34..37: one decision template, its subject and body
 * edited once for everyone (fill-ins stay in braces and are filled for each
 * recipient on the server), a tick per recipient, a preview for any one of
 * them, then Send to n. Each recipient's message id is made when the screen
 * loads, so a second Send (a double click, another tab) sends no one twice.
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
  // The list as the screen loaded it: the page re-renders after Send (with fewer to tell), but the results list everyone sent to.
  const [recipients] = useState(loaded);
  const [messageIds] = useState(() => Object.fromEntries(recipients.map((r) => [r.applicationId, uuidv7()])));
  const [ticked, setTicked] = useState(() => new Set(recipients.filter((r) => r.hasEmail).map((r) => r.applicationId)));
  const first = templates[0];
  const [templateId, setTemplateId] = useState(first?.id ?? "");
  const [subject, setSubject] = useState(first?.subject ?? "");
  const [body, setBody] = useState(first?.body ?? "");
  const [previewFor, setPreviewFor] = useState(recipients.find((r) => r.hasEmail)?.applicationId ?? "");
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Fields>({});
  const [results, setResults] = useState<DecisionResult[] | null>(null);
  const [sending, startSending] = useTransition();

  const chosen = templates.find((t) => t.id === templateId);
  const edited = chosen ? subject !== chosen.subject || body !== chosen.body : subject !== "" || body !== "";
  const count = recipients.filter((r) => r.hasEmail && ticked.has(r.applicationId)).length;
  const previewed = recipients.find((r) => r.applicationId === previewFor);
  const preview = useMemo(() => {
    if (!previewed) return null;
    const values = fillInValues({ personName: previewed.personName, roleTitle, senderName });
    return { subject: fillTemplate(subject, values), body: fillTemplate(body, values) };
  }, [previewed, roleTitle, senderName, subject, body]);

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

  function choose(next: string) {
    if (edited && !window.confirm("Replace your changes with this template?")) return;
    const t = templates.find((x) => x.id === next);
    setTemplateId(next);
    setSubject(t?.subject ?? "");
    setBody(t?.body ?? "");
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
    startSending(async () => {
      let result: DecisionBatchActionResult;
      try {
        result = await sendDecisionBatchAction(roleId, {
          templateId: templateId || null,
          subject,
          body,
          recipients: recipients.map((r) => ({
            applicationId: r.applicationId,
            messageId: messageIds[r.applicationId],
            // A recipient with no email address is in the batch and skipped with that cause.
            selected: !r.hasEmail || ticked.has(r.applicationId),
          })),
        });
      } catch {
        setError(CONNECTION);
        return;
      }
      if (result.ok) {
        setResults(result.data.results);
        const sent = result.data.results.filter((r) => r.result === "sent").length;
        announceSaved(`${sent} decision ${sent === 1 ? "message" : "messages"} sent`);
      } else {
        const f: Fields = result.error.fields ?? {};
        setFields(f);
        setError(f.subject || f.body ? null : (f.templateId ?? result.error.message));
      }
    });
  }

  if (results) {
    const byId = new Map(results.map((r) => [r.applicationId, r]));
    return (
      <div className="flex flex-col gap-4">
        <div className="rounded-lg border border-alabaster bg-white p-5" data-testid="decision-results">
          <h4 className="m-0">Results</h4>
          <ul className="mt-2">
            {recipients.map((r) => {
              const res = byId.get(r.applicationId);
              const kind = res?.result ?? "not_selected";
              return (
                <li key={r.applicationId} className="flex flex-wrap items-center gap-2 border-t border-alabaster py-2.5 first:border-t-0" data-testid="decision-result">
                  <Link href={`/roles/${roleId}/applications/${r.applicationId}`} className="font-bold text-espresso underline-offset-4 hover:underline">
                    {r.personName}
                  </Link>
                  <span className={`${BASE} ${RESULT_CLASS[kind] ?? "border-alabaster bg-porcelain text-espresso"}`} data-testid="decision-result-status">
                    {RESULT_TEXT[kind]}
                    {kind === "invalid" && res?.message ? `: ${res.message}` : ""}
                  </span>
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
      className="flex flex-col gap-4 min-[760px]:grid min-[760px]:grid-cols-2 min-[760px]:items-start min-[760px]:gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!sending && count > 0 && subject.trim() && body.trim()) send();
      }}
    >
      <div className="flex flex-col gap-3 rounded-lg border border-alabaster bg-white p-5" data-testid="decision-message">
        <h4 className="m-0">Message</h4>
        <div>
          <label htmlFor="decision-template" className="eyebrow block">
            Template
          </label>
          <select id="decision-template" className={inputClass} value={templateId} disabled={sending} onChange={(e) => choose(e.target.value)}>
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
            onChange={(e) => setSubject(e.target.value)}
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
            onChange={(e) => setBody(e.target.value)}
            aria-invalid={fields.body ? true : undefined}
            aria-describedby={fields.body ? "decision-body-error" : "decision-fill-ins"}
          />
          <FieldError id="decision-body-error" message={fields.body} />
          <p id="decision-fill-ins" className="mt-1 text-sm text-[#6d6a66]">
            Edit once for everyone. Fill-ins are filled for each candidate: {FILL_INS.join(", ")}.
          </p>
        </div>
        {preview ? (
          <div className="rounded-md border border-alabaster bg-porcelain p-3" data-testid="decision-preview">
            <label htmlFor="decision-preview-for" className="eyebrow block">
              Preview for
            </label>
            <select id="decision-preview-for" className={inputClass} value={previewFor} onChange={(e) => setPreviewFor(e.target.value)}>
              {recipients
                .filter((r) => r.hasEmail)
                .map((r) => (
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
        <h4 className="m-0">Candidates who still need a decision message</h4>
        <ul>
          {recipients.map((r) => (
            <li key={r.applicationId} className="flex flex-wrap items-center gap-2 border-t border-alabaster py-2.5 first:border-t-0" data-testid="decision-recipient">
              {r.hasEmail ? (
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
                  <span aria-hidden="true">⚠ </span>No email address: will be skipped
                </span>
              )}
            </li>
          ))}
        </ul>
        {error ? <ErrorBox>{error}</ErrorBox> : null}
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Link href={`/roles/${roleId}`} className="rounded-md px-3 py-1.5 text-sm font-semibold text-charcoal underline underline-offset-4 hover:decoration-2">
            Cancel
          </Link>
          <button type="submit" className={primaryButton} disabled={sending || count === 0 || subject.trim() === "" || body.trim() === ""}>
            {sending ? "Sending…" : `Send to ${count}`}
          </button>
        </div>
        {sending ? (
          <p role="status" className="text-sm text-[#6d6a66]">
            Sending one at a time. Keep this page open.
          </p>
        ) : null}
      </div>
    </form>
  );
}
