"use client";

import { useState, useTransition } from "react";
import type { MessageItem, TemplateOption } from "@/src/access/messages";
import { messageFailureText, messageKindLabel, messageStatusLabel, type MessageStatus, type SendableMessageKind } from "@/src/comms/model";
import { formatDayTime } from "../../../../format";
import { draftMessageAction, retryMessageAction, sendMessageAction, type SendResult } from "../../../message-actions";
import { announceSaved, Dialog, ErrorBox, FieldError, inputClass, primaryButton, secondaryButton, textButton } from "../../../ui";

const CONNECTION = "Couldn't reach the dashboard. Check your connection and try again.";
const BASE = "inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-semibold";

const STATUS_CLASS: Record<MessageStatus, string> = {
  sent: "border-sage bg-sage text-white",
  sending: "border-wheat bg-[color-mix(in_srgb,var(--ccc-wheat)_30%,white)] text-[#6e5d3a]",
  failed: "border-clay bg-[color-mix(in_srgb,var(--ccc-clay)_18%,white)] text-[#7d4033]",
};

/**
 * E05-REQ-13, E05-UJ-1: the application's messages, newest first, with
 * kind, subject, status, sender and time; Show message opens the full text.
 * Send message only with `message.send` and an email address; otherwise one
 * line says why. Failed (or long-Sending) messages offer Try again to senders.
 */
export function MessagesCard({
  applicationId,
  messages,
  templates,
  canSend,
  email,
  firstName,
}: {
  applicationId: string;
  messages: MessageItem[];
  templates: TemplateOption[];
  canSend: boolean;
  email: string | null;
  firstName: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="order-1 rounded-lg border border-alabaster bg-white p-5" data-testid="messages-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="m-0">Messages</h4>
        {canSend && email ? (
          <button type="button" className={secondaryButton} onClick={() => setOpen(true)}>
            Send message
          </button>
        ) : null}
      </div>
      {!email ? (
        <p className="mt-2 text-sm text-[#6d6a66]" data-testid="messages-no-email">
          {firstName} has no email address, so messages can&apos;t be sent.
        </p>
      ) : !canSend ? (
        <p className="mt-2 text-sm text-[#6d6a66]" data-testid="messages-not-sender">
          Only the hiring manager sends messages.
        </p>
      ) : null}
      {messages.length === 0 ? (
        <p className="mt-3 text-sm text-[#6d6a66]">No messages yet.</p>
      ) : (
        <ul className="mt-2">
          {messages.map((m) => (
            <MessageRow key={m.id} message={m} canSend={canSend} />
          ))}
        </ul>
      )}
      {canSend && email ? (
        <SendMessageDialog
          key={open ? "open" : "closed"}
          open={open}
          onClose={() => setOpen(false)}
          applicationId={applicationId}
          templates={templates}
          email={email}
        />
      ) : null}
    </div>
  );
}

function MessageRow({ message: m, canSend }: { message: MessageItem; canSend: boolean }) {
  const [shown, setShown] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const bodyId = `message-body-${m.id}`;

  function retry() {
    setError(null);
    startTransition(async () => {
      let result: SendResult;
      try {
        result = await retryMessageAction(m.id);
      } catch {
        setError(CONNECTION);
        return;
      }
      if (!result.ok) setError(result.error.message);
      else announceSaved(result.data.status === "sent" ? "Message sent" : "Message failed to send");
    });
  }

  return (
    <li className="border-t border-alabaster py-3 first:border-t-0" data-testid="message">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`${BASE} border-alabaster bg-porcelain text-espresso`}>{messageKindLabel(m.kind)}</span>
        <b className="break-words text-base" data-testid="message-subject">
          {m.subject}
        </b>
        <span className={`${BASE} ${STATUS_CLASS[m.status]}`} data-testid="message-status">
          {messageStatusLabel(m.status)}
        </span>
      </div>
      <p className="mt-1 text-[13px] font-semibold text-[#6d6a66]">
        {m.senderName ?? "Sent automatically"} · <span className="tabular-nums">{formatDayTime(m.sentAt ?? m.createdAt)}</span> · to {m.toEmail}
      </p>
      {m.status === "failed" && m.failure ? <p className="mt-1 text-sm">{messageFailureText(m.failure)}</p> : null}
      {m.redacted && m.status !== "sent" ? <p className="mt-1 text-sm text-[#6d6a66]">This message held a personal link, so it can&apos;t be sent again.</p> : null}
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="px-0 text-[13px] font-semibold text-charcoal underline underline-offset-4 hover:decoration-2"
          aria-expanded={shown}
          aria-controls={bodyId}
          onClick={() => setShown((v) => !v)}
        >
          {shown ? "Hide message" : "Show message"}
        </button>
        {canSend && m.retryable ? (
          <button type="button" className={secondaryButton} disabled={pending} onClick={retry}>
            {pending ? "Trying again…" : "Try again"}
          </button>
        ) : null}
      </div>
      {error ? (
        <div className="mt-2">
          <ErrorBox>{error}</ErrorBox>
        </div>
      ) : null}
      {shown ? (
        <p id={bodyId} className="mt-2 whitespace-pre-wrap break-words border-l-2 border-alabaster pl-2 text-base" data-testid="message-body">
          {m.body}
        </p>
      ) : null}
    </li>
  );
}

type Fields = { subject?: string; body?: string; kind?: string };

/** E05-UJ-1: template → server-filled draft → edit → Send. Send is disabled while it runs (no double send). */
function SendMessageDialog({
  open,
  onClose,
  applicationId,
  templates,
  email,
}: {
  open: boolean;
  onClose: () => void;
  applicationId: string;
  templates: TemplateOption[];
  email: string;
}) {
  const [templateId, setTemplateId] = useState("");
  const [kind, setKind] = useState<SendableMessageKind>("update");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Fields>({});
  const [loading, startLoading] = useTransition();
  const [sending, startSending] = useTransition();

  function choose(next: string) {
    setTemplateId(next);
    setError(null);
    setFields({});
    if (!next) return;
    startLoading(async () => {
      try {
        const result = await draftMessageAction(applicationId, next);
        if (!result.ok) {
          setError(result.error.message);
          return;
        }
        setKind(result.data.kind);
        setSubject(result.data.subject);
        setBody(result.data.body);
      } catch {
        setError(CONNECTION);
      }
    });
  }

  function send() {
    setError(null);
    setFields({});
    startSending(async () => {
      let result: SendResult;
      try {
        result = await sendMessageAction(applicationId, { templateId: templateId || null, kind, subject, body });
      } catch {
        setError(CONNECTION);
        return;
      }
      if (result.ok) {
        onClose();
        announceSaved(result.data.status === "sent" ? "Message sent" : result.data.status === "failed" ? "Message failed to send" : "Message sending");
      } else {
        const f = result.error.fields ?? {};
        setFields(f);
        setError(f.subject || f.body ? null : result.error.message);
      }
    });
  }

  const busy = loading || sending;
  return (
    <Dialog open={open} onClose={onClose} title="Send message" testId="send-message-dialog">
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy && subject.trim() && body.trim()) send();
        }}
      >
        <p className="text-sm">
          <span className="eyebrow">To</span> {email}
        </p>
        <div>
          <label htmlFor="message-template" className="eyebrow block">
            Template
          </label>
          <select id="message-template" className={inputClass} value={templateId} disabled={busy} onChange={(e) => choose(e.target.value)}>
            <option value="">No template</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>
        <fieldset>
          <legend className="eyebrow">Kind</legend>
          <div className="mt-1 flex gap-4 text-base">
            {(["update", "decision"] as const).map((k) => (
              <label key={k} className="flex items-center gap-1.5">
                <input type="radio" name="message-kind" value={k} checked={kind === k} disabled={busy} onChange={() => setKind(k)} />
                {messageKindLabel(k)}
              </label>
            ))}
          </div>
        </fieldset>
        <div>
          <label htmlFor="message-subject" className="eyebrow block">
            Subject
          </label>
          <input
            id="message-subject"
            className={inputClass}
            value={subject}
            maxLength={200}
            disabled={loading}
            onChange={(e) => setSubject(e.target.value)}
            aria-invalid={fields.subject ? true : undefined}
            aria-describedby={fields.subject ? "message-subject-error" : undefined}
          />
          <FieldError id="message-subject-error" message={fields.subject} />
        </div>
        <div>
          <label htmlFor="message-body" className="eyebrow block">
            Message
          </label>
          <textarea
            id="message-body"
            rows={10}
            className={inputClass}
            value={body}
            disabled={loading}
            onChange={(e) => setBody(e.target.value)}
            aria-invalid={fields.body ? true : undefined}
            aria-describedby={fields.body ? "message-body-error" : undefined}
          />
          <FieldError id="message-body-error" message={fields.body} />
        </div>
        {error ? <ErrorBox>{error}</ErrorBox> : null}
        <div className="flex justify-end gap-2">
          <button type="button" className={textButton} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primaryButton} disabled={busy || subject.trim() === "" || body.trim() === ""}>
            {sending ? "Sending…" : "Send"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
