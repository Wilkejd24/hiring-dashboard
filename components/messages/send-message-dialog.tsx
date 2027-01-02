"use client";

// The "Send message" dialog: pick a template, edit, attach files, send now or later.

import { useEffect, useRef, useState, useTransition } from "react";
import { v7 as uuidv7 } from "uuid";
import type { TemplateOption } from "@/data/access/messages";
import { messageKindLabel, type SendableMessageKind } from "@/data/comms/model";
import { AttachmentPicker } from "./attachment-picker";
import { SendTimeFields } from "./send-time-fields";
import type { AttachmentRef } from "@/data/comms/attachment-limits";
import { defaultSendLater, sendLaterLabel, type SendLaterTime } from "@/data/comms/send-later";
import { draftMessageAction, sendMessageAction, type SendResult } from "@/app/(staff)/roles/message-actions";
import { announceSaved } from "@/components/display/saved-message";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { inputClass, primaryButton, textButton } from "@/components/controls/styles";
import { useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { CONNECTION } from "@/components/forms/connection-error";
import { shownStatus, STATUS_ANNOUNCEMENT } from "./message-status-announcement";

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
  afterAll = false,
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
  /** This screen says nothing was to be sent: a decision message from it is sent after all. */
  afterAll?: boolean;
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
        result = await sendMessageAction(applicationId, { messageId, templateId: templateId || null, kind, subject, body, attachments: files, sendLater: later, ...(afterAll ? { afterAll } : {}) });
      } catch {
        setError(CONNECTION);
        return;
      }
      if (result.ok) {
        onClose();
        announceSaved(later && result.data.sendAfter ? `Scheduled for ${sendLaterLabel(new Date(result.data.sendAfter))}` : STATUS_ANNOUNCEMENT[shownStatus(result.data)]);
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
