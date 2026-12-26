"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import type { AttachableFile } from "@/data/access/messages";
import { fileSizeLabel, MAX_ATTACHMENTS, MAX_ATTACHMENTS_BYTES, type AttachmentRef } from "@/data/comms/attachment-limits";
import { SEND_LATER_MAX_DAYS, SEND_LATER_TIMES, sendLaterValue, type SendLaterTime } from "@/data/comms/send-later";
import { churchDate, shiftChurchDate } from "@/data/comms/model";
import { acceptsByName, DOCUMENT_ACCEPT } from "@/data/core/document-types";
import { attachableFilesAction, cancelMessageAction, rescheduleMessageAction, sendNowAction } from "../../../message-actions";
import { announceSaved, Dialog, ErrorBox, FieldError, inputClass, primaryButton, secondaryButton, textButton, useUnsavedGuard, useChanged } from "../../../ui";

/** Epic 16, story 9: the parts of sending a message later and with files. */

const CONNECTION = "Couldn't reach the dashboard. Check your connection and try again.";

/** Day and time, in church time. The times offered are the ones the dashboard honours (send-later.ts). */
export function SendTimeFields({
  value,
  onChange,
  disabled,
  error,
}: {
  value: SendLaterTime;
  onChange: (next: SendLaterTime) => void;
  disabled?: boolean;
  error?: string;
}) {
  const [today] = useState(() => churchDate(new Date()));
  return (
    <div className="mt-2">
      <div className="flex flex-wrap gap-3">
        <div className="min-w-40 flex-1">
          <label htmlFor="send-date" className="eyebrow block">
            Day
          </label>
          <input
            id="send-date"
            type="date"
            className={inputClass}
            value={value.date}
            min={today}
            max={shiftChurchDate(today, SEND_LATER_MAX_DAYS)}
            required
            disabled={disabled}
            onChange={(e) => onChange({ ...value, date: e.target.value })}
            aria-describedby={error ? "send-time-error" : "send-time-hint"}
          />
        </div>
        <div className="min-w-32 flex-1">
          <label htmlFor="send-time" className="eyebrow block">
            Time (Central)
          </label>
          <select id="send-time" className={inputClass} value={value.time} disabled={disabled} onChange={(e) => onChange({ ...value, time: e.target.value })}>
            {SEND_LATER_TIMES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <p id="send-time-hint" className="mt-1 text-[13px] text-text-muted">
        Between 7:00 AM and 9:45 PM.
      </p>
      <FieldError id="send-time-error" message={error} />
    </div>
  );
}

const keyOf = (f: AttachmentRef) => `${f.source}:${f.id}`;

/**
 * Attach files: this candidate's documents, the company files, or one uploaded here (which becomes one of the
 * candidate's documents, with the same type and size checks).
 */
export function AttachmentPicker({
  applicationId,
  chosen,
  onChange,
  disabled,
  onUploading,
  error,
}: {
  applicationId: string;
  chosen: AttachmentRef[];
  onChange: (next: AttachmentRef[]) => void;
  disabled?: boolean;
  onUploading: (busy: boolean) => void;
  error?: string;
}) {
  const [open, setOpen] = useState(false);
  const [available, setAvailable] = useState<AttachableFile[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  // The latest selection, for the upload that finishes after it may have changed.
  const current = useRef(chosen);
  useEffect(() => {
    current.current = chosen;
  }, [chosen]);

  async function load() {
    try {
      setAvailable(await attachableFilesAction(applicationId));
    } catch {
      setProblem(CONNECTION);
    }
  }

  function toggle(file: AttachableFile) {
    const on = chosen.some((c) => keyOf(c) === keyOf(file));
    onChange(on ? chosen.filter((c) => keyOf(c) !== keyOf(file)) : [...chosen, { source: file.source, id: file.id }]);
  }

  async function upload(file: File) {
    setProblem(null);
    const check = acceptsByName(file.name, file.size);
    if (!check.ok) return setProblem(check.message);
    if (file.size > MAX_ATTACHMENTS_BYTES) return setProblem("Too big to attach: 15 MB or less.");
    setUploading(true);
    onUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const response = await fetch(`/applications/${applicationId}/documents`, { method: "POST", body: form });
      const result = (await response.json()) as { ok: true; data: { documentId: string } } | { ok: false; error: { message: string } };
      if (!result.ok) return setProblem(result.error.message);
      await load();
      if (current.current.length < MAX_ATTACHMENTS) onChange([...current.current, { source: "document", id: result.data.documentId }]);
    } catch {
      setProblem(CONNECTION);
    } finally {
      setUploading(false);
      onUploading(false);
    }
  }

  if (!open) {
    return (
      <div>
        <button
          type="button"
          className={textButton}
          disabled={disabled}
          onClick={() => {
            setOpen(true);
            void load();
          }}
        >
          Attach files
        </button>
      </div>
    );
  }

  const total = (available ?? []).filter((f) => chosen.some((c) => keyOf(c) === keyOf(f))).reduce((sum, f) => sum + f.sizeBytes, 0);
  const group = (source: AttachableFile["source"], title: string) => {
    const files = (available ?? []).filter((f) => f.source === source);
    if (files.length === 0) return null;
    return (
      <div>
        <p className="text-[13px] font-semibold text-text-muted">{title}</p>
        <ul>
          {files.map((f) => {
            const on = chosen.some((c) => keyOf(c) === keyOf(f));
            return (
              <li key={keyOf(f)}>
                <label className="flex items-center gap-1.5 py-1 text-base max-[759px]:min-h-11">
                  <input type="checkbox" checked={on} disabled={disabled || (!on && chosen.length >= MAX_ATTACHMENTS)} onChange={() => toggle(f)} />
                  <span className="min-w-0 break-all">{f.fileName}</span>
                  <span className="whitespace-nowrap text-[13px] text-text-muted">{fileSizeLabel(f.sizeBytes)}</span>
                </label>
              </li>
            );
          })}
        </ul>
      </div>
    );
  };

  return (
    <fieldset data-testid="attachment-picker">
      <legend className="eyebrow">Attach files</legend>
      <div className="mt-1 flex max-h-48 flex-col gap-2 overflow-y-auto">
        {available === null && !problem ? <p className="text-sm text-text-muted">Loading files…</p> : null}
        {available?.length === 0 ? <p className="text-sm text-text-muted">No files yet. Upload one.</p> : null}
        {group("document", "This candidate's documents")}
        {group("company", "Company files")}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input
          ref={input}
          type="file"
          accept={DOCUMENT_ACCEPT}
          className="sr-only"
          tabIndex={-1}
          aria-label="Upload a file to attach"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void upload(file);
          }}
        />
        <button type="button" className={secondaryButton} disabled={disabled || uploading} onClick={() => input.current?.click()}>
          {uploading ? "Uploading…" : "Upload a file"}
        </button>
        <span className="text-[13px] text-text-muted">
          {chosen.length > 0 ? `${chosen.length} chosen, ${fileSizeLabel(total)} of 15 MB` : `Up to ${MAX_ATTACHMENTS} files, 15 MB together`}
        </span>
      </div>
      <p className="mt-1 text-[13px] text-text-muted">An uploaded file is also kept in this candidate&apos;s documents.</p>
      {problem ? <ErrorBox>{problem}</ErrorBox> : null}
      <FieldError id="message-attachments-error" message={error} />
    </fieldset>
  );
}

/** Send now, Change time and Cancel on a message set to send later (waiting or held). */
export function SendLaterActions({ messageId, scheduledFor }: { messageId: string; scheduledFor: Date }) {
  const [error, setError] = useState<string | null>(null);
  const [changing, setChanging] = useState(false);
  const [pending, startTransition] = useTransition();

  function run(action: (id: string) => Promise<{ ok: boolean; data?: object; error?: { message: string } }>, done: string) {
    setError(null);
    startTransition(async () => {
      try {
        const result = await action(messageId);
        if (!result.ok) setError(result.error?.message ?? CONNECTION);
        else if ((result.data as { status?: string } | undefined)?.status === "failed") setError("The message couldn't be sent. Use Try again below.");
        else if ((result.data as { status?: string } | undefined)?.status === "sending") setError("The message is recorded; sending isn't confirmed yet.");
        else announceSaved(done);
      } catch {
        setError(CONNECTION);
      }
    });
  }

  return (
    <>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <button type="button" className={secondaryButton} disabled={pending} onClick={() => run(sendNowAction, "Message sent")}>
          Send now
        </button>
        <button type="button" className={secondaryButton} disabled={pending} onClick={() => setChanging(true)}>
          Change time
        </button>
        <button type="button" className={textButton} disabled={pending} onClick={() => run(cancelMessageAction, "Message cancelled")}>
          Cancel message
        </button>
      </div>
      {changing ? <ChangeTimeDialog messageId={messageId} scheduledFor={scheduledFor} onClose={() => setChanging(false)} /> : null}
      {error ? (
        <div className="mt-2">
          <ErrorBox>{error}</ErrorBox>
        </div>
      ) : null}
    </>
  );
}

function ChangeTimeDialog({ messageId, scheduledFor, onClose }: { messageId: string; scheduledFor: Date; onClose: () => void }) {
  const [when, setWhen] = useState(() => sendLaterValue(new Date(scheduledFor)));
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  useUnsavedGuard(useChanged(when) && !saving, "Discard this unsaved time?");
  return (
    <Dialog open onClose={() => (saving ? undefined : onClose())} title="Change time" testId="change-time-dialog">
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          startSaving(async () => {
            try {
              const result = await rescheduleMessageAction(messageId, when);
              if (result.ok) {
                onClose();
                announceSaved("Time changed");
              } else setError(result.error.message);
            } catch {
              setError(CONNECTION);
            }
          });
        }}
      >
        <SendTimeFields value={when} onChange={setWhen} disabled={saving} />
        {error ? <ErrorBox>{error}</ErrorBox> : null}
        <div className="flex justify-end gap-2">
          <button type="button" className={textButton} disabled={saving} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primaryButton} disabled={saving}>
            {saving ? "Saving…" : "Save time"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
