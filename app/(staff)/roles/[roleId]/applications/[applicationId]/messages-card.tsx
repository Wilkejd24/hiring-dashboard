"use client";

import { Chip } from "@/app/ui/chip";
import { useEffect, useRef, useState, useTransition } from "react";
import { v7 as uuidv7 } from "uuid";
import type { ContactItem, MessageItem, ReplyItem, TemplateOption } from "@/src/access/messages";
import {
  CONTACT_MAX_AGE_DAYS,
  CONTACT_NOTE_MAX_LENGTH,
  contactWayLabel,
  contactWays,
  churchDate,
  messageFailureText,
  messageHeldText,
  messageDeliveryLabel,
  messageCancelText,
  messageKindLabel,
  messageStatusLabel,
  shiftChurchDate,
  type ContactWay,
  type DecidedOutcome,
  type MessageStatus,
  type SendableMessageKind,
} from "@/src/comms/model";
import { formatChurchDate, formatDayTime } from "../../../../format";
import { HeldMessageActions } from "../../../held-controls";
import { AttachmentPicker, SendLaterActions, SendTimeFields } from "./message-compose";
import type { AttachmentRef } from "@/src/comms/attachment-limits";
import { fileSizeLabel } from "@/src/comms/attachment-limits";
import { defaultSendLater, sendLaterLabel, type SendLaterTime } from "@/src/comms/send-later";
import { splitReply } from "@/src/comms/reply-split";
import { stepAction } from "../../../step-actions";
import {
  draftMessageAction,
  logContactAction,
  resendMessageAction,
  retryMessageAction,
  sendMessageAction,
  type LogContactResult,
  type SendResult,
} from "../../../message-actions";
import { sendWelcomeAction } from "../../../actions";
import { CorrectContactDialog } from "./correct-contact-dialog";
import { announceSaved, Dialog, ErrorBox, FieldError, inputClass, primaryButton, secondaryButton, textButton, useUnsavedGuard, useChanged } from "../../../ui";

const CONNECTION = "Couldn't reach the dashboard. Check your connection and try again.";
const BASE = "inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-semibold";

const STATUS_CLASS: Record<MessageStatus, string> = {
  sent: "border-sage bg-sage text-white",
  sending: "border-wheat bg-[color-mix(in_srgb,var(--ccc-wheat)_30%,var(--tint))] text-wheat-ink",
  failed: "border-clay bg-[color-mix(in_srgb,var(--ccc-clay)_18%,var(--tint))] text-clay-ink",
  scheduled: "border-wheat bg-[color-mix(in_srgb,var(--ccc-wheat)_30%,var(--tint))] text-wheat-ink",
  cancelled: "border-divider bg-porcelain text-text-muted",
};

/** Story 9.5 (E09-REQ-20): what the email service reported after a Sent message. A bounce is the one that needs a person. */
const DELIVERY_CLASS: Record<NonNullable<MessageItem["delivery"]>, string> = {
  delivered: "border-sage text-(--sage-deep)",
  bounced: "border-clay bg-[color-mix(in_srgb,var(--ccc-clay)_18%,var(--tint))] text-clay-ink",
  complained: "border-wheat bg-[color-mix(in_srgb,var(--ccc-wheat)_30%,var(--tint))] text-wheat-ink",
};

export const DECISION_EVENT = "hiring:decision-recorded";
export type DecisionAnnounced = { applicationId: string; outcome: DecidedOutcome };

/**
 * E05-REQ-38: tells the Messages card that this application was just declined
 * or hired (the Move menu is gone once the page shows the outcome, so the card
 * offers the decision message).
 */
export function announceDecision(applicationId: string, outcome: DecidedOutcome) {
  window.dispatchEvent(new CustomEvent<DecisionAnnounced>(DECISION_EVENT, { detail: { applicationId, outcome } }));
}

export const STAGE_MOVE_EVENT = "hiring:stage-moved";
export type StageMoveAnnounced = { applicationId: string; stageId: string };

/**
 * Story 9.6 (E09-REQ-24): tells the profile that this application was just moved to a stage, so it can offer that
 * stage's suggested message. Only an offer: nothing is sent because of a move (E09-REQ-25).
 */
export function announceStageMove(applicationId: string, stageId: string) {
  window.dispatchEvent(new CustomEvent<StageMoveAnnounced>(STAGE_MOVE_EVENT, { detail: { applicationId, stageId } }));
}

/** E05-REQ-43: why a Failed or stuck decision message offers no Try again. */
const RETRY_BLOCKED_TEXT: Record<NonNullable<MessageItem["retryBlocked"]>, string> = {
  told: "Not sent again: this candidate was already told.",
  decision_changed: "Not sent again: the decision changed since this message.",
  no_decision: "This application has no decision now. Send a new message instead.",
};

/**
 * E07-REQ-41, 42: a message that held a personal link and was never confirmed is not resent. Its row says so and,
 * when the step it carried is known, offers a new step email (the existing send-again action for that step).
 */
function NewStepEmail({ applicationId, stepId, firstName }: { applicationId: string; stepId: string; firstName: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        className={secondaryButton}
        disabled={pending}
        onClick={() => {
          setError(null);
          startTransition(async () => {
            try {
              const result = await stepAction("send", applicationId, stepId);
              if (result.ok) announceSaved(`Sent to ${firstName}.`);
              else setError(result.error.message);
            } catch {
              setError(CONNECTION);
            }
          });
        }}
      >
        {pending ? "Sending…" : "Send a new step email"}
      </button>
      {error ? <ErrorBox>{error}</ErrorBox> : null}
    </>
  );
}

/**
 * E08-REQ-53: a failed welcome or welcome reminder held a personal link, so Try again is not possible; this sends a
 * new welcome from the failed row (a fresh link, the Welcome template), the same action as Send welcome.
 */
function NewWelcomeEmail({ applicationId, firstName }: { applicationId: string; firstName: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        className={secondaryButton}
        disabled={pending}
        data-testid="send-new-welcome"
        onClick={() => {
          setError(null);
          startTransition(async () => {
            try {
              const result = await sendWelcomeAction(applicationId);
              if (result?.ok) announceSaved(`Welcome sent to ${firstName}.`);
              else setError(result ? result.error.message : CONNECTION);
            } catch {
              setError(CONNECTION);
            }
          });
        }}
      >
        {pending ? "Sending…" : "Send a new welcome"}
      </button>
      {error ? <ErrorBox>{error}</ErrorBox> : null}
    </>
  );
}

export function MessageRow({
  message: m,
  canSend,
  firstName,
  applicationId,
  renewStepId,
  canNewWelcome,
}: {
  message: MessageItem;
  canSend: boolean;
  firstName: string;
  applicationId: string;
  /** The step this message's link opened, when it can be told (a step still waiting on the candidate). */
  renewStepId: string | null;
  /** The latest welcome or reminder, with onboarding.manage and a live onboarding (E08-REQ-53). */
  canNewWelcome: boolean;
}) {
  const stuckLink = m.unconfirmed && m.redacted && m.status !== "sent";
  const [shown, setShown] = useState(false);
  const [resending, setResending] = useState(false);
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
      else announceSaved(STATUS_ANNOUNCEMENT[result.data.status]);
    });
  }

  return (
    <li className="border-t border-divider py-3 first:border-t-0" data-testid="message">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`${BASE} border-divider bg-porcelain text-espresso`}>{messageKindLabel(m.kind)}</span>
        <b className="break-words text-base" data-testid="message-subject">
          {m.subject}
        </b>
        <span className={`${BASE} ${m.heldReason ? STATUS_CLASS.failed : STATUS_CLASS[m.status]}`} data-testid="message-status">
          {m.heldReason ? "Held" : messageStatusLabel(m.status)}
        </span>
        {m.status === "sent" && m.delivery ? (
          <span className={`${BASE} ${DELIVERY_CLASS[m.delivery]}`} data-testid="message-delivery">
            {m.delivery === "bounced" ? <span aria-hidden="true">⚠ </span> : null}
            {messageDeliveryLabel(m.delivery)}
          </span>
        ) : null}
      </div>
      <p className="mt-1 text-[13px] font-semibold text-text-muted">
        {m.senderName ?? (m.status === "sent" ? "Sent automatically" : "Automatic message")} · <span className="tabular-nums">{formatDayTime(m.sentAt ?? m.createdAt)}</span> · to {m.toEmail}
      </p>
      {m.status === "failed" && m.failure ? <p className="mt-1 text-sm">{messageFailureText(m.failure)}</p> : null}
      {m.attachments.length > 0 ? (
        <p className="mt-1 break-all text-sm text-text-muted" data-testid="message-attachments">
          Attached: {m.attachments.map((a) => `${a.fileName} (${fileSizeLabel(a.sizeBytes)})`).join(", ")}
        </p>
      ) : null}
      {m.status === "scheduled" && m.scheduledFor ? (
        <>
          <p className="mt-1 text-sm" data-testid="message-send-later">
            {m.heldReason ? messageHeldText(m.heldReason) : `Scheduled for ${sendLaterLabel(m.scheduledFor)} (Central).`}
          </p>
          {canSend ? <SendLaterActions messageId={m.id} scheduledFor={m.scheduledFor} /> : null}
        </>
      ) : m.status === "scheduled" && m.sendAfter ? (
        <HeldMessageActions messageId={m.id} sendAfter={m.sendAfter} canSend={canSend} />
      ) : null}
      {m.status === "cancelled" ? (
        <p className="mt-1 text-sm" data-testid="message-cancelled">
          {messageCancelText(m.cancelReason)}
          {m.cancelReason === "sender" && m.cancelledByName ? ` by ${m.cancelledByName}` : ""}. It was never sent.
        </p>
      ) : null}
      {stuckLink ? (
        <p className="mt-1 text-sm" data-testid="message-stuck-link">
          We couldn&apos;t confirm this email arrived. It held {firstName}&apos;s personal link, so we don&apos;t resend it.
        </p>
      ) : null}
      {m.unconfirmed && !stuckLink ? (
        <p className="mt-1 text-sm" data-testid="message-unconfirmed">
          {m.resendable ? "Not confirmed: this message may have reached the candidate." : "Not confirmed — it may not have been sent."}
        </p>
      ) : null}
      {m.redacted && m.status !== "sent" && !stuckLink ? <p className="mt-1 text-sm text-text-muted">This message held a personal link, so it can&apos;t be sent again.</p> : null}
      {m.retryBlocked ? (
        <p className="mt-1 text-sm text-text-muted" data-testid="message-retry-blocked">
          {RETRY_BLOCKED_TEXT[m.retryBlocked]}
        </p>
      ) : null}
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
        {canNewWelcome && m.redacted && m.status === "failed" && (m.kind === "welcome" || m.kind === "welcome_reminder") ? (
          <NewWelcomeEmail applicationId={applicationId} firstName={firstName} />
        ) : null}
        {canSend && stuckLink && renewStepId ? <NewStepEmail applicationId={applicationId} stepId={renewStepId} firstName={firstName} /> : null}
        {canSend && m.resendable ? (
          <button type="button" className={secondaryButton} onClick={() => setResending(true)}>
            Send again
          </button>
        ) : null}
      </div>
      {canSend && m.resendable ? (
        <ResendDialog key={resending ? "resend-open" : "resend-closed"} open={resending} onClose={() => setResending(false)} message={m} />
      ) : null}
      {error ? (
        <div className="mt-2">
          <ErrorBox>{error}</ErrorBox>
        </div>
      ) : null}
      {shown ? (
        <p id={bodyId} className="mt-2 whitespace-pre-wrap break-words border-l-2 border-divider pl-2 text-base" data-testid="message-body">
          {m.body}
        </p>
      ) : null}
    </li>
  );
}

/**
 * Epic 16, story 3: a candidate's emailed reply. The text is theirs and untrusted: it is put on the page as plain
 * text only, so no markup, link or picture in it does anything.
 */
export function ReplyRow({ reply: r }: { reply: ReplyItem }) {
  const [shown, setShown] = useState(r.isNew);
  const bodyId = `reply-body-${r.id}`;
  const { reply, quoted } = splitReply(r.body);
  const kept = r.files.filter((f) => f.documentId);
  const notKept = r.files.filter((f) => !f.documentId);
  return (
    <li className="border-t border-divider py-3 first:border-t-0" data-testid="reply">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`${BASE} border-divider bg-porcelain text-espresso`}>{r.automatic ? "Automatic answer" : "Reply"}</span>
        <b className="break-words text-base" data-testid="reply-subject">
          {r.subject || "(no subject)"}
        </b>
        {r.isNew ? <Chip variant="accent">New</Chip> : null}
      </div>
      <p className="mt-1 break-all text-[13px] font-semibold text-text-muted">
        From {r.fromEmail || "an unknown address"} · <span className="tabular-nums">{formatDayTime(r.receivedAt)}</span>
      </p>
      {r.otherAddress ? (
        <p className="mt-1 text-sm" data-testid="reply-other-address">
          This isn&apos;t the email address on file.
        </p>
      ) : null}
      {kept.length > 0 ? (
        <p className="mt-1 break-all text-sm text-text-muted" data-testid="reply-files">
          Added to Documents: {kept.map((f) => `${f.fileName} (${fileSizeLabel(f.sizeBytes)})`).join(", ")}
        </p>
      ) : null}
      {notKept.length > 0 ? (
        <p className="mt-1 break-all text-sm" data-testid="reply-files-not-kept">
          Not kept: {notKept.map((f) => `${f.fileName} (${f.refused})`).join(", ")}
        </p>
      ) : null}
      <button
        type="button"
        className="mt-1 min-h-9 px-0 text-[13px] font-semibold text-charcoal underline underline-offset-4 hover:decoration-2 max-[759px]:min-h-11"
        aria-expanded={shown}
        aria-controls={bodyId}
        onClick={() => setShown((v) => !v)}
      >
        {shown ? "Hide reply" : "Show reply"}
      </button>
      {shown ? (
        <div id={bodyId} className="mt-1">
          <p className="whitespace-pre-wrap break-words border-l-2 border-divider pl-2 text-base" data-testid="reply-body">
            {reply}
          </p>
          {quoted ? (
            <details data-testid="reply-earlier">
              <summary className="min-h-9 content-center text-[13px] font-semibold text-charcoal underline underline-offset-4 hover:decoration-2 max-[759px]:min-h-11">
                Show earlier email
              </summary>
              <p className="whitespace-pre-wrap break-words border-l-2 border-divider pl-2 text-sm text-text-muted">{quoted}</p>
            </details>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

/**
 * Story 6.10: a stuck Sending message 23 hours or more old may have reached the
 * candidate, and the email service may no longer recognise it as a repeat.
 * Send again only after the sender ticks that they checked it wasn't received.
 */
function ResendDialog({ open, onClose, message: m }: { open: boolean; onClose: () => void; message: MessageItem }) {
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sending, startSending] = useTransition();

  function resend() {
    setError(null);
    startSending(async () => {
      let result: SendResult;
      try {
        result = await resendMessageAction(m.id, checked);
      } catch {
        setError(CONNECTION);
        return;
      }
      if (result.ok) {
        onClose();
        announceSaved(STATUS_ANNOUNCEMENT[result.data.status]);
      } else setError(result.error.message);
    });
  }

  return (
    <Dialog open={open} onClose={() => (sending ? undefined : onClose())} title="Send again?" testId="resend-dialog">
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!sending && checked) resend();
        }}
      >
        <p className="text-base">
          &ldquo;{m.subject}&rdquo; to {m.toEmail} was never confirmed, and it may have reached the candidate. Sending again could give them a second copy.
        </p>
        <label className="flex items-center gap-1.5 text-base">
          <input type="checkbox" checked={checked} disabled={sending} onChange={(e) => setChecked(e.target.checked)} />
          I&apos;ve checked the candidate didn&apos;t receive it
        </label>
        {error ? <ErrorBox>{error}</ErrorBox> : null}
        <div className="flex justify-end gap-2">
          <button type="button" className={textButton} disabled={sending} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primaryButton} disabled={sending || !checked}>
            {sending ? "Sending…" : "Send again"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/** E05-REQ-29, 30: one logged contact: its way, date, who logged it, the note, and "Decision" when it told the decision. */
export function ContactRow({ contact: c, canCorrect }: { contact: ContactItem; canCorrect: boolean }) {
  const [correcting, setCorrecting] = useState(false);
  return (
    <li className="border-t border-divider py-3 first:border-t-0" data-testid="logged-contact">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`${BASE} border-divider bg-porcelain text-espresso`}>Logged contact</span>
        <b className="text-base" data-testid="contact-way">
          {contactWayLabel(c.way)}
        </b>
        {c.isDecision ? (
          <span className={`${BASE} border-espresso text-espresso`} data-testid="contact-decision">
            Decision
          </span>
        ) : null}
      </div>
      <p className="mt-1 text-[13px] font-semibold text-text-muted">
        <span className="tabular-nums">{formatChurchDate(c.contactedOn)}</span>
        {c.loggedByName ? ` · logged by ${c.loggedByName}` : ""}
      </p>
      {c.note ? (
        <p className="mt-2 whitespace-pre-wrap break-words border-l-2 border-divider pl-2 text-base" data-testid="contact-note">
          {c.note}
        </p>
      ) : null}
      {canCorrect ? (
        <>
          <div className="mt-1">
            <button
              type="button"
              className="px-0 text-[13px] font-semibold text-charcoal underline underline-offset-4 hover:decoration-2"
              aria-label={`Correct the ${contactWayLabel(c.way).toLowerCase()} contact of ${formatChurchDate(c.contactedOn)}`}
              onClick={() => setCorrecting(true)}
            >
              Correct
            </button>
          </div>
          <CorrectContactDialog key={correcting ? "correct-open" : "correct-closed"} open={correcting} onClose={() => setCorrecting(false)} contact={c} />
        </>
      ) : null}
    </li>
  );
}

type ContactFields = { contactedOn?: string; way?: string; note?: string; isDecision?: string };

/** E05-REQ-28, 30, E05-UJ-3: date (today or earlier), way, an optional note, and "This was the decision". */
export function LogContactDialog({
  open,
  onClose,
  applicationId,
  hasOutcome,
}: {
  open: boolean;
  onClose: () => void;
  applicationId: string;
  hasOutcome: boolean;
}) {
  // Today in Chicago when the dialog opens (it mounts on open), so a page left
  // open past midnight still allows today. The server's check is the authority.
  const [today] = useState(() => churchDate(new Date()));
  const [contactedOn, setContactedOn] = useState(today);
  const [way, setWay] = useState<ContactWay>("phone");
  const [note, setNote] = useState("");
  const [isDecision, setIsDecision] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<ContactFields>({});
  const [saving, startSaving] = useTransition();
  useUnsavedGuard(useChanged({ contactedOn, way, note: note.trim(), isDecision }) && open && !saving, "Discard this unsaved contact?");

  function save() {
    setError(null);
    setFields({});
    startSaving(async () => {
      let result: LogContactResult;
      try {
        result = await logContactAction(applicationId, { contactedOn, way, note, isDecision });
      } catch {
        setError(CONNECTION);
        return;
      }
      if (result.ok) {
        onClose();
        announceSaved("Contact logged");
      } else {
        const f: ContactFields = result.error.fields ?? {};
        setFields(f);
        // Date, way and note show their own messages; the box holds the rest.
        setError(f.isDecision ?? (f.contactedOn || f.way || f.note ? null : result.error.message));
      }
    });
  }

  return (
    <Dialog open={open} onClose={() => (saving ? undefined : onClose())} title="Log contact" testId="log-contact-dialog">
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!saving && contactedOn) save();
        }}
      >
        <p className="text-sm text-text-muted">A call, an email from your own inbox or a conversation. It resets the no-contact clock.</p>
        <div>
          <label htmlFor="contact-date" className="eyebrow block">
            Date
          </label>
          <input
            id="contact-date"
            type="date"
            className={inputClass}
            value={contactedOn}
            min={shiftChurchDate(today, -CONTACT_MAX_AGE_DAYS)}
            max={today}
            required
            disabled={saving}
            onChange={(e) => setContactedOn(e.target.value)}
            aria-invalid={fields.contactedOn ? true : undefined}
            aria-describedby={fields.contactedOn ? "contact-date-error" : undefined}
          />
          <FieldError id="contact-date-error" message={fields.contactedOn} />
        </div>
        <fieldset>
          <legend id="contact-way-label" className="eyebrow">
            How
          </legend>
          <div
            role="radiogroup"
            aria-labelledby="contact-way-label"
            aria-invalid={fields.way ? true : undefined}
            aria-describedby={fields.way ? "contact-way-error" : undefined}
            className="mt-1 flex flex-col gap-1 text-base"
          >
            {contactWays.map((w) => (
              <label key={w} className="flex items-center gap-1.5">
                <input
                  type="radio"
                  name="contact-way"
                  value={w}
                  checked={way === w}
                  disabled={saving}
                  onChange={() => setWay(w)}
                />
                {contactWayLabel(w)}
              </label>
            ))}
          </div>
          <FieldError id="contact-way-error" message={fields.way} />
        </fieldset>
        <div>
          <label htmlFor="contact-note" className="eyebrow block">
            Note (optional)
          </label>
          <textarea
            id="contact-note"
            rows={4}
            maxLength={CONTACT_NOTE_MAX_LENGTH}
            className={inputClass}
            value={note}
            disabled={saving}
            onChange={(e) => setNote(e.target.value)}
            aria-invalid={fields.note ? true : undefined}
            aria-describedby={fields.note ? "contact-note-error" : undefined}
          />
          <FieldError id="contact-note-error" message={fields.note} />
        </div>
        <label className="flex items-center gap-1.5 text-base">
          <input type="checkbox" checked={isDecision} disabled={saving} onChange={(e) => setIsDecision(e.target.checked)} />
          This was the decision
        </label>
        {hasOutcome ? null : (
          <p className="-mt-2 text-sm text-text-muted" data-testid="contact-decision-hint">
            No decision is recorded on this application yet.
          </p>
        )}
        {error ? <ErrorBox>{error}</ErrorBox> : null}
        <div className="flex justify-end gap-2">
          <button type="button" className={textButton} disabled={saving} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primaryButton} disabled={saving || !contactedOn}>
            {saving ? "Saving…" : "Log contact"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/** What the saved message says after a send or a retry. */
const STATUS_ANNOUNCEMENT: Record<MessageStatus, string> = {
  sent: "Message sent",
  failed: "Message failed to send",
  sending: "Message recorded; sending not confirmed yet",
  scheduled: "Message scheduled: it goes in 5 minutes unless you cancel it",
  cancelled: "Message cancelled",
};

type Fields = { subject?: string; body?: string; kind?: string; templateId?: string; messageId?: string; attachments?: string; sendLater?: string };

/** E05-UJ-1: template → server-filled draft → edit → Send. Send is disabled while it runs (no double send). */
export function SendMessageDialog({
  open,
  onClose,
  applicationId,
  templates,
  email,
  initialTemplateId = null,
  initialKind = "update",
}: {
  open: boolean;
  onClose: () => void;
  applicationId: string;
  templates: TemplateOption[];
  email: string;
  /** E05-REQ-38: a template drafted as the dialog opens (the decision prompt). */
  initialTemplateId?: string | null;
  /** The kind the dialog starts with: Decision from the decision prompt, even with no template (E05-REQ-45). */
  initialKind?: SendableMessageKind;
}) {
  // One id per opened dialog: a second Send of it records and sends nothing new.
  const [messageId] = useState(() => uuidv7());
  const [templateId, setTemplateId] = useState("");
  const current = useRef("");
  // The subject and body as the last draft filled them: anything else is the person's own edit.
  const [drafted, setDrafted] = useState({ subject: "", body: "" });
  const [kind, setKind] = useState<SendableMessageKind>(initialKind);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [files, setFiles] = useState<AttachmentRef[]>([]);
  const [uploading, setUploading] = useState(false);
  const [later, setLater] = useState<SendLaterTime | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Fields>({});
  const [loading, startLoading] = useTransition();
  const [sending, startSending] = useTransition();
  const edited = subject !== drafted.subject || body !== drafted.body;
  useUnsavedGuard(open && !sending && (edited || files.length > 0 || later !== null), "Discard your unsaved message?");

  function choose(next: string) {
    if (next && edited && (subject.trim() || body.trim()) && !window.confirm("Replace your changes with this template?")) return;
    current.current = next;
    setTemplateId(next);
    setError(null);
    setFields({});
    if (!next) return;
    startLoading(async () => {
      const failed = (message: string) => {
        if (current.current !== next) return;
        current.current = "";
        setTemplateId("");
        setError(message);
      };
      try {
        const result = await draftMessageAction(applicationId, next);
        // A late answer for a template no longer chosen is ignored.
        if (current.current !== next) return;
        if (!result.ok) return failed(result.error.message);
        setDrafted({ subject: result.data.subject, body: result.data.body });
        setKind(result.data.kind);
        setSubject(result.data.subject);
        setBody(result.data.body);
      } catch {
        failed(CONNECTION);
      }
    });
  }

  // Drafts the starting template once, when the dialog opens with one.
  const started = useRef(false);
  useEffect(() => {
    if (!open || !initialTemplateId || started.current) return;
    started.current = true;
    choose(initialTemplateId);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opened dialog
  }, [open, initialTemplateId]);

  function send() {
    setError(null);
    setFields({});
    startSending(async () => {
      let result: SendResult;
      try {
        result = await sendMessageAction(applicationId, { messageId, templateId: templateId || null, kind, subject, body, attachments: files, sendLater: later });
      } catch {
        setError(CONNECTION);
        return;
      }
      if (result.ok) {
        onClose();
        announceSaved(later && result.data.sendAfter ? `Scheduled for ${sendLaterLabel(new Date(result.data.sendAfter))}` : STATUS_ANNOUNCEMENT[result.data.status]);
      } else {
        const f: Fields = result.error.fields ?? {};
        setFields(f);
        // A field without its own place on the form (kind, template, id) shows its message in the box.
        setError(f.subject || f.body || f.sendLater || f.attachments ? null : (f.kind ?? f.templateId ?? f.messageId ?? result.error.message));
      }
    });
  }

  const busy = loading || sending || uploading;
  return (
    <Dialog open={open} onClose={() => (sending ? undefined : onClose())} title="Send message" testId="send-message-dialog">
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
            maxLength={10000}
            className={inputClass}
            value={body}
            disabled={loading}
            onChange={(e) => setBody(e.target.value)}
            aria-invalid={fields.body ? true : undefined}
            aria-describedby={fields.body ? "message-body-error" : undefined}
          />
          <FieldError id="message-body-error" message={fields.body} />
        </div>
        <AttachmentPicker applicationId={applicationId} chosen={files} onChange={setFiles} disabled={sending} onUploading={setUploading} error={fields.attachments} />
        <fieldset>
          <legend className="eyebrow">When</legend>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-base">
            <label className="flex items-center gap-1.5">
              <input type="radio" name="message-when" checked={!later} disabled={sending} onChange={() => setLater(null)} />
              In 5 minutes
            </label>
            <label className="flex items-center gap-1.5">
              <input type="radio" name="message-when" checked={later !== null} disabled={sending} onChange={() => setLater(defaultSendLater())} />
              Later
            </label>
          </div>
          {later ? <SendTimeFields value={later} onChange={setLater} disabled={sending} error={fields.sendLater} /> : null}
        </fieldset>
        {error ? <ErrorBox>{error}</ErrorBox> : null}
        <p className="text-sm text-text-muted">
          {later
            ? "You can change the time, send it now or cancel it from the Messages list. If something changes first, it is held instead of sent."
            : "It goes in 5 minutes. Until then you can cancel it or send it now from the Messages list."}
        </p>
        <div className="flex justify-end gap-2">
          <button type="button" className={textButton} disabled={sending} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primaryButton} disabled={busy || subject.trim() === "" || body.trim() === ""}>
            {sending ? "Sending…" : later ? "Schedule" : "Send"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
