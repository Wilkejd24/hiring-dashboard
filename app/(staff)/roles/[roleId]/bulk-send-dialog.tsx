"use client";

// The dialog that sends a templated message to each selected candidate.

import { useRef, useState } from "react";
import { v7 as uuidv7 } from "uuid";
import type { TemplateOption } from "@/data/access/messages";
import { unfilledFillIns } from "@/data/comms/fill-ins";
import type { MessageDraft } from "@/data/comms/messages/templates";
import { cancelMessageAction, draftMessageAction } from "../message-actions";
import { announceSaved } from "@/components/display/saved-message";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox } from "@/components/forms/form-messages";
import { inputClass, primaryButton, secondaryButton } from "@/components/controls/styles";
import { useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { bulkSendAction } from "./bulk-actions";
import { shownStatus } from "@/components/messages/message-status-announcement";
import { Footer } from "./bulk-footer";
import { Names } from "./bulk-name-list";
import { Results } from "./bulk-results";
import { people, useRun, type DialogProps } from "./use-bulk-run";

const SENT_NOTE = {
  scheduled: undefined,
  sent: undefined,
  sending: "recorded; sending isn't confirmed yet",
} as const;

export function SendDialog({ picked, templates, onClose, onDone }: DialogProps & { templates: TemplateOption[] }) {
  const withEmail = picked.filter((p) => p.hasEmail);
  const skipped = picked.filter((p) => !p.hasEmail);
  const [templateId, setTemplateId] = useState("");
  const [previewId, setPreviewId] = useState(withEmail[0]?.id ?? "");
  const [preview, setPreview] = useState<MessageDraft | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [cancelled, setCancelled] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const wanted = useRef("");
  const { progress, outcomes, run } = useRun(onDone);
  // One id per person for this dialog: a second click records and sends nothing new.
  const [messageIds] = useState(() => new Map(picked.map((p) => [p.id, uuidv7()])));
  const [held, setHeld] = useState(false);
  useUnsavedGuard(templateId !== "" && !progress && !outcomes, "Discard your unsaved message?");

  async function show(template: string, person: string) {
    setTemplateId(template);
    setPreviewId(person);
    setPreview(null);
    setProblem(null);
    wanted.current = `${template}:${person}`;
    if (!template || !person) return;
    try {
      const result = await draftMessageAction(person, template);
      if (wanted.current !== `${template}:${person}`) return;
      if (result.ok) setPreview(result.data);
      else setProblem(result.error.message);
    } catch {
      if (wanted.current === `${template}:${person}`) setProblem("Couldn't load the preview. Check your connection and try again.");
    }
  }

  const unfilled = preview ? [...unfilledFillIns(preview.subject), ...unfilledFillIns(preview.body)] : [];

  function send() {
    const to = withEmail;
    void run([...to, ...skipped], async (p) => {
      if (!p.hasEmail) return { ok: false, note: "No email address, so nothing was sent." };
      const result = await bulkSendAction(p.id, { messageId: messageIds.get(p.id)!, templateId });
      if (!result.ok) return { ok: false, note: result.error.message };
      const { messageId } = result.data;
      const status = shownStatus(result.data);
      if (status === "failed") return { ok: false, note: "The message couldn't be sent. Use Try again on their profile." };
      if (status === "scheduled") setHeld(true);
      return { ok: true, messageId: status === "scheduled" ? messageId : undefined, note: SENT_NOTE[status as keyof typeof SENT_NOTE] };
    });
  }

  async function cancelAll() {
    setCancelling(true);
    let stopped = 0;
    let gone = 0;
    for (const o of outcomes ?? []) {
      if (!o.messageId) continue;
      try {
        const result = await cancelMessageAction(o.messageId);
        if (result.ok) stopped++;
        else gone++;
      } catch {
        gone++;
      }
    }
    setCancelled(
      `${stopped} ${stopped === 1 ? "message" : "messages"} cancelled.${gone > 0 ? ` ${gone} could not be cancelled: check those profiles.` : ""}`,
    );
    setCancelling(false);
    announceSaved(stopped > 0 ? "Messages cancelled" : "Nothing was cancelled");
  }

  return (
    <Dialog open onClose={() => (progress || cancelling ? undefined : onClose())} title={outcomes ? "Send message: done" : `Send a message to ${people(withEmail.length)}`} testId="bulk-send-dialog">
      {outcomes ? (
        <Results outcomes={outcomes} doneLabel={held ? "Waiting to send" : "Sent"} onClose={onClose}>
          {held ? (
            cancelled ? (
              <p role="status" className="text-sm" data-testid="bulk-cancelled">
                {cancelled}
              </p>
            ) : (
              <div className="flex flex-col gap-2" data-testid="bulk-held">
                <p className="text-sm">These messages go in 5 minutes. Until then you can cancel them here, or one at a time on each profile.</p>
                <div>
                  <button type="button" className={secondaryButton} disabled={cancelling} onClick={cancelAll}>
                    {cancelling ? "Cancelling…" : "Cancel these messages"}
                  </button>
                </div>
              </div>
            )
          ) : null}
        </Results>
      ) : (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (preview && unfilled.length === 0) send();
          }}
        >
          <p className="text-sm">Each person gets their own message.</p>
          <Names list={withEmail} testId="bulk-names" />
          {skipped.length > 0 ? (
            <div className="text-sm" data-testid="bulk-no-email">
              <p className="m-0 text-warning-text">Skipped, no email address: {skipped.map((p) => p.name).join(", ")}</p>
            </div>
          ) : null}
          <div>
            <label htmlFor="bulk-template" className="mb-1 block text-sm font-semibold">
              Template
            </label>
            <select id="bulk-template" className={inputClass} value={templateId} disabled={progress !== null} onChange={(e) => void show(e.target.value, previewId)}>
              <option value="">Choose a template</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <p className="mt-1 text-sm text-text-muted">To change the wording, edit the template first.</p>
          </div>
          {templateId && withEmail.length > 1 ? (
            <div>
              <label htmlFor="bulk-preview-person" className="mb-1 block text-sm font-semibold">
                Preview for
              </label>
              <select id="bulk-preview-person" className={inputClass} value={previewId} disabled={progress !== null} onChange={(e) => void show(templateId, e.target.value)}>
                {withEmail.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          {preview ? (
            <div className="rounded-(--radius) border border-border bg-surface-subtle p-3 text-sm" data-testid="bulk-preview">
              <p className="m-0 font-semibold">{preview.subject}</p>
              <p className="m-0 mt-2 max-h-48 overflow-y-auto whitespace-pre-wrap">{preview.body}</p>
            </div>
          ) : null}
          {unfilled.length > 0 ? <ErrorBox>This template still has {[...new Set(unfilled)].join(", ")}, which can&apos;t be filled in here. Choose another.</ErrorBox> : null}
          {problem ? <ErrorBox>{problem}</ErrorBox> : null}
          <Footer progress={progress} verb="Sending" onClose={onClose}>
            <button type="submit" className={primaryButton} disabled={progress !== null || !preview || unfilled.length > 0 || withEmail.length === 0}>
              Send {withEmail.length} {withEmail.length === 1 ? "message" : "messages"}
            </button>
          </Footer>
        </form>
      )}
    </Dialog>
  );
}
