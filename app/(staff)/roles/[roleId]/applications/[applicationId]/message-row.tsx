"use client";

// One sent, scheduled or failed message in the activity list, with what can still be done to it.

import { useState, useTransition } from "react";
import type { MessageItem } from "@/data/access/messages";
import {
  messageFailureText,
  messageHeldText,
  messageDeliveryLabel,
  messageCancelText,
  messageKindLabel,
  messageStatusLabel,
  type MessageStatus,
} from "@/data/comms/model";
import { formatDayTime } from "@/components/formatting/format";
import { HeldMessageActions } from "../../../held-controls";
import { SendLaterActions } from "./send-later-actions";
import { fileSizeLabel } from "@/data/comms/attachment-limits";
import { sendLaterLabel } from "@/data/comms/send-later";
import { retryMessageAction, type SendResult } from "../../../message-actions";
import { announceSaved } from "@/components/display/saved-message";
import { ErrorBox } from "@/components/forms/form-messages";
import { secondaryButton } from "@/components/controls/styles";
import { CONNECTION } from "@/components/forms/connection-error";
import { BASE } from "./message-chip-class";
import { shownStatus, STATUS_ANNOUNCEMENT } from "@/components/messages/message-status-announcement";
import { NewStepEmail, NewWelcomeEmail } from "./new-link-email-buttons";
import { ResendDialog } from "./resend-message-dialog";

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

/** E05-REQ-43: why a Failed or stuck message offers no Try again. */
const RETRY_BLOCKED_TEXT: Record<NonNullable<MessageItem["retryBlocked"]>, string> = {
  told: "Not sent again: this candidate was already told.",
  decision_changed: "Not sent again: the decision changed since this message.",
  no_decision: "This application has no decision now. Send a new message instead.",
  by_choice: "Not sent again: you chose to send them nothing.",
  address_changed: "Not sent again: the email address changed. Write a new message instead.",
};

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
      else announceSaved(STATUS_ANNOUNCEMENT[shownStatus(result.data)]);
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
          {m.heldReason ? "Held" : m.status === "failed" && m.failure === "unreachable" ? "Not confirmed" : messageStatusLabel(m.status)}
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
