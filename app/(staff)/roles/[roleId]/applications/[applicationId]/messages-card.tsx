"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { v7 as uuidv7 } from "uuid";
import type { ContactItem, MessageItem, TemplateOption } from "@/src/access/messages";
import {
  CONTACT_MAX_AGE_DAYS,
  CONTACT_NOTE_MAX_LENGTH,
  contactWayLabel,
  contactWays,
  churchDate,
  messageFailureText,
  messageKindLabel,
  messageStatusLabel,
  shiftChurchDate,
  defaultDecisionTemplate,
  type ContactWay,
  type DecidedOutcome,
  type MessageStatus,
  type SendableMessageKind,
} from "@/src/comms/model";
import { formatChurchDate, formatDayTime } from "../../../../format";
import {
  draftMessageAction,
  logContactAction,
  resendMessageAction,
  retryMessageAction,
  sendMessageAction,
  type LogContactResult,
  type SendResult,
} from "../../../message-actions";
import { CorrectContactDialog } from "./correct-contact-dialog";
import { announceSaved, Dialog, ErrorBox, FieldError, inputClass, primaryButton, secondaryButton, textButton } from "../../../ui";

const CONNECTION = "Couldn't reach the dashboard. Check your connection and try again.";
const BASE = "inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-semibold";

const STATUS_CLASS: Record<MessageStatus, string> = {
  sent: "border-sage bg-sage text-white",
  sending: "border-wheat bg-[color-mix(in_srgb,var(--ccc-wheat)_30%,white)] text-[#6e5d3a]",
  failed: "border-clay bg-[color-mix(in_srgb,var(--ccc-clay)_18%,white)] text-[#7d4033]",
};

const DECISION_EVENT = "hiring:decision-recorded";
type DecisionAnnounced = { applicationId: string; outcome: DecidedOutcome };

/**
 * E05-REQ-38: tells the Messages card that this application was just declined
 * or hired (the Move menu is gone once the page shows the outcome, so the card
 * offers the decision message).
 */
export function announceDecision(applicationId: string, outcome: DecidedOutcome) {
  window.dispatchEvent(new CustomEvent<DecisionAnnounced>(DECISION_EVENT, { detail: { applicationId, outcome } }));
}

type Entry = { type: "message"; day: string; at: number; message: MessageItem } | { type: "contact"; day: string; at: number; contact: ContactItem };

/**
 * E05-REQ-29: messages and logged contacts in one list, newest first. A
 * message counts on the church date it was sent (or recorded); a logged
 * contact on its own date. The same day: the later recorded first.
 */
function entries(messages: MessageItem[], contacts: ContactItem[]): Entry[] {
  const all: Entry[] = [
    ...messages.map((m): Entry => {
      const when = m.sentAt ?? m.createdAt;
      return { type: "message", day: churchDate(when), at: when.getTime(), message: m };
    }),
    ...contacts.map((c): Entry => ({ type: "contact", day: c.contactedOn, at: c.createdAt.getTime(), contact: c })),
  ];
  return all.sort((a, b) => (a.day === b.day ? b.at - a.at : a.day < b.day ? 1 : -1));
}

/**
 * E05-REQ-13, 29, E05-UJ-1, 3: the application's messages and logged
 * contacts, newest first. Messages show kind, subject, status, sender and
 * time; Show message opens the full text. Send message only with
 * `message.send` and an email address; otherwise one line says why. Failed
 * (or long-Sending) messages offer Try again to senders. Log contact
 * (`message.send`) records a call or an outside email.
 */
export function MessagesCard({
  applicationId,
  messages,
  contacts,
  templates,
  canSend,
  email,
  firstName,
  hasOutcome,
  decisionTold,
  currentUserId,
  isAdmin,
}: {
  applicationId: string;
  messages: MessageItem[];
  contacts: ContactItem[];
  templates: TemplateOption[];
  canSend: boolean;
  email: string | null;
  firstName: string;
  /** The application has an outcome (for the "This was the decision" hint). */
  hasOutcome: boolean;
  /** E05-REQ-42: the server's rule: told for the current decision (the same as the readout and the batch). */
  decisionTold: boolean;
  /** Who is looking: the person who logged a contact, or an admin, may correct it (D12). */
  currentUserId: string;
  isAdmin: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [logging, setLogging] = useState(false);
  // E05-REQ-38: the outcome's decision template, offered right after a decline or a hire.
  // Declined: "Not moving forward"; Hired: "Welcome aboard". With it retired or renamed, no
  // template: the message starts empty (E05-REQ-45).
  const [prompt, setPrompt] = useState<{ template: TemplateOption | null } | null>(null);
  const [startWith, setStartWith] = useState<{ templateId: string | null; kind: SendableMessageKind } | null>(null);
  // What the listener reads, kept current without re-binding it on every render.
  const latest = useRef({ canSend, email, templates, told: false });
  // Already told for the current decision (the server's rule, E05-REQ-42): no prompt.
  const told = decisionTold;
  useEffect(() => {
    latest.current = { canSend, email, templates, told };
  });
  useEffect(() => {
    const onDecision = (e: Event) => {
      const { applicationId: decided, outcome } = (e as CustomEvent<DecisionAnnounced>).detail;
      const now = latest.current;
      if (decided !== applicationId || !now.canSend || !now.email || now.told) return;
      setPrompt({ template: defaultDecisionTemplate(now.templates, outcome) });
    };
    window.addEventListener(DECISION_EVENT, onDecision);
    return () => window.removeEventListener(DECISION_EVENT, onDecision);
  }, [applicationId]);
  const list = entries(messages, contacts);
  return (
    <div className="order-1 rounded-lg border border-alabaster bg-white p-5" data-testid="messages-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="m-0">Messages</h4>
        {canSend ? (
          <div className="flex flex-wrap gap-2">
            <button type="button" className={secondaryButton} onClick={() => setLogging(true)}>
              Log contact
            </button>
            {email ? (
              <button
                type="button"
                className={secondaryButton}
                onClick={() => {
                  setStartWith(null);
                  setOpen(true);
                }}
              >
                Send message
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
      {!email ? (
        <p className="mt-2 text-sm text-[#6d6a66]" data-testid="messages-no-email">
          {firstName} has no email address, so messages can&apos;t be sent.
        </p>
      ) : !canSend ? (
        <p className="mt-2 text-sm text-[#6d6a66]" data-testid="messages-not-sender">
          Only hiring managers and admins send messages.
        </p>
      ) : null}
      {list.length === 0 ? (
        <p className="mt-3 text-sm text-[#6d6a66]">No messages or logged contacts yet.</p>
      ) : (
        <ul className="mt-2">
          {list.map((e) =>
            e.type === "message" ? (
              <MessageRow key={e.message.id} message={e.message} canSend={canSend} />
            ) : (
              <ContactRow key={e.contact.id} contact={e.contact} canCorrect={canSend && (e.contact.loggedBy === currentUserId || isAdmin)} />
            ),
          )}
        </ul>
      )}
      {canSend ? (
        <LogContactDialog
          key={logging ? "log-open" : "log-closed"}
          open={logging}
          onClose={() => setLogging(false)}
          applicationId={applicationId}
          hasOutcome={hasOutcome}
        />
      ) : null}
      {canSend && email ? (
        <SendMessageDialog
          key={open ? `open:${startWith ? `${startWith.kind}:${startWith.templateId ?? ""}` : ""}` : "closed"}
          open={open}
          onClose={() => setOpen(false)}
          applicationId={applicationId}
          templates={templates}
          email={email}
          initialTemplateId={startWith?.templateId ?? null}
          initialKind={startWith?.kind ?? "update"}
        />
      ) : null}
      {canSend && email ? (
        <Dialog open={prompt !== null} onClose={() => setPrompt(null)} title="Send a decision message?" testId="decision-prompt">
          <p className="text-base">
            Let {firstName} know the decision.{" "}
            {prompt?.template
              ? `The message opens with the ${prompt.template.name} template for you to edit.`
              : "There's no template for this decision, so the message opens empty for you to write."}
          </p>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className={textButton} onClick={() => setPrompt(null)}>
              Not now
            </button>
            <button
              type="button"
              className={primaryButton}
              onClick={() => {
                setStartWith({ templateId: prompt?.template?.id ?? null, kind: "decision" });
                setPrompt(null);
                setOpen(true);
              }}
            >
              Write decision message
            </button>
          </div>
        </Dialog>
      ) : null}
    </div>
  );
}

/** E05-REQ-43: why a Failed or stuck decision message offers no Try again. */
const RETRY_BLOCKED_TEXT: Record<NonNullable<MessageItem["retryBlocked"]>, string> = {
  told: "Not sent again: this candidate was already told.",
  decision_changed: "Not sent again: the decision changed since this message.",
  no_decision: "This application has no decision now. Send a new message instead.",
};

function MessageRow({ message: m, canSend }: { message: MessageItem; canSend: boolean }) {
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
        {m.senderName ?? (m.status === "sent" ? "Sent automatically" : "Automatic message")} · <span className="tabular-nums">{formatDayTime(m.sentAt ?? m.createdAt)}</span> · to {m.toEmail}
      </p>
      {m.status === "failed" && m.failure ? <p className="mt-1 text-sm">{messageFailureText(m.failure)}</p> : null}
      {m.unconfirmed ? (
        <p className="mt-1 text-sm" data-testid="message-unconfirmed">
          {m.resendable ? "Not confirmed: this message may have reached the candidate." : "Not confirmed — it may not have been sent."}
        </p>
      ) : null}
      {m.redacted && m.status !== "sent" ? <p className="mt-1 text-sm text-[#6d6a66]">This message held a personal link, so it can&apos;t be sent again.</p> : null}
      {m.retryBlocked ? (
        <p className="mt-1 text-sm text-[#6d6a66]" data-testid="message-retry-blocked">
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
        <p id={bodyId} className="mt-2 whitespace-pre-wrap break-words border-l-2 border-alabaster pl-2 text-base" data-testid="message-body">
          {m.body}
        </p>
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
function ContactRow({ contact: c, canCorrect }: { contact: ContactItem; canCorrect: boolean }) {
  const [correcting, setCorrecting] = useState(false);
  return (
    <li className="border-t border-alabaster py-3 first:border-t-0" data-testid="logged-contact">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`${BASE} border-alabaster bg-porcelain text-espresso`}>Logged contact</span>
        <b className="text-base" data-testid="contact-way">
          {contactWayLabel(c.way)}
        </b>
        {c.isDecision ? (
          <span className={`${BASE} border-espresso text-espresso`} data-testid="contact-decision">
            Decision
          </span>
        ) : null}
      </div>
      <p className="mt-1 text-[13px] font-semibold text-[#6d6a66]">
        <span className="tabular-nums">{formatChurchDate(c.contactedOn)}</span>
        {c.loggedByName ? ` · logged by ${c.loggedByName}` : ""}
      </p>
      {c.note ? (
        <p className="mt-2 whitespace-pre-wrap break-words border-l-2 border-alabaster pl-2 text-base" data-testid="contact-note">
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
function LogContactDialog({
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
        <p className="text-sm text-[#6d6a66]">A call, an email from your own inbox or a conversation. It resets the no-contact clock.</p>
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
          <p className="-mt-2 text-sm text-[#6d6a66]" data-testid="contact-decision-hint">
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
};

type Fields = { subject?: string; body?: string; kind?: string; templateId?: string; messageId?: string };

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
  const drafted = useRef({ subject: "", body: "" });
  const [kind, setKind] = useState<SendableMessageKind>(initialKind);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Fields>({});
  const [loading, startLoading] = useTransition();
  const [sending, startSending] = useTransition();

  function choose(next: string) {
    const edited = subject !== drafted.current.subject || body !== drafted.current.body;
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
        drafted.current = { subject: result.data.subject, body: result.data.body };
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
        result = await sendMessageAction(applicationId, { messageId, templateId: templateId || null, kind, subject, body });
      } catch {
        setError(CONNECTION);
        return;
      }
      if (result.ok) {
        onClose();
        announceSaved(STATUS_ANNOUNCEMENT[result.data.status]);
      } else {
        const f: Fields = result.error.fields ?? {};
        setFields(f);
        // A field without its own place on the form (kind, template, id) shows its message in the box.
        setError(f.subject || f.body ? null : (f.kind ?? f.templateId ?? f.messageId ?? result.error.message));
      }
    });
  }

  const busy = loading || sending;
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
        {error ? <ErrorBox>{error}</ErrorBox> : null}
        <div className="flex justify-end gap-2">
          <button type="button" className={textButton} disabled={sending} onClick={onClose}>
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
