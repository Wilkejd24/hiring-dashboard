"use client";

import Link from "@/app/ui/link";
import { useRef, useState } from "react";
import { v7 as uuidv7 } from "uuid";
import type { TemplateOption } from "@/src/access/messages";
import type { MessageDraft } from "@/src/comms/messages/templates";
import { unfilledFillIns } from "@/src/comms/fill-ins";
import type { Stage } from "@/src/hiring/setup-definition";
import { button, link } from "@/app/ui/styles";
import { cancelMessageAction, draftMessageAction } from "../message-actions";
import { announceSaved, Dialog, ErrorBox, inputClass, primaryButton, secondaryButton, textButton, useUnsavedGuard } from "../ui";
import { bulkDeclineAction, bulkDoneAction, bulkMoveAction, bulkSendAction } from "./bulk-actions";

/**
 * Story 16.4: the dialogs behind Move to stage, Send message and Decline on the
 * selected candidates. Each dialog works through its list one candidate at a
 * time and then says who was done and who wasn't, and why.
 */

export type Person = { id: string; name: string; hasEmail: boolean };
type Outcome = { person: Person; ok: boolean; note?: string; messageId?: string };

const CONNECTION = "Couldn't reach the dashboard. Check their profile before trying again.";
const people = (n: number) => `${n} ${n === 1 ? "candidate" : "candidates"}`;

/** Runs one call per person, in order, keeping each answer. */
function useRun(onDone: (doneIds: string[]) => void) {
  const [progress, setProgress] = useState<{ at: number; of: number } | null>(null);
  const [outcomes, setOutcomes] = useState<Outcome[] | null>(null);
  const running = useRef(false);
  async function run(list: Person[], one: (person: Person) => Promise<Omit<Outcome, "person">>) {
    if (running.current) return;
    running.current = true;
    const all: Outcome[] = [];
    for (const [i, person] of list.entries()) {
      setProgress({ at: i + 1, of: list.length });
      try {
        all.push({ person, ...(await one(person)) });
      } catch {
        all.push({ person, ok: false, note: CONNECTION });
      }
    }
    try {
      await bulkDoneAction();
    } catch {
      // The changes are saved; the list catches up on the next load.
    }
    running.current = false;
    setProgress(null);
    setOutcomes(all);
    onDone(all.filter((o) => o.ok).map((o) => o.person.id));
  }
  return { progress, outcomes, run };
}

function Names({ list, testId }: { list: Person[]; testId?: string }) {
  return (
    <ul className="m-0 max-h-40 list-disc overflow-y-auto pl-5 text-sm" data-testid={testId}>
      {list.map((p) => (
        <li key={p.id}>{p.name}</li>
      ))}
    </ul>
  );
}

function Results({ outcomes, doneLabel, onClose, children }: { outcomes: Outcome[]; doneLabel: string; onClose: () => void; children?: React.ReactNode }) {
  const done = outcomes.filter((o) => o.ok);
  const not = outcomes.filter((o) => !o.ok);
  return (
    <div className="flex flex-col gap-3" data-testid="bulk-results">
      {done.length > 0 ? (
        <section>
          <h3 className="mb-1 text-sm font-semibold">
            {doneLabel} ({done.length})
          </h3>
          <ul className="m-0 max-h-40 list-disc overflow-y-auto pl-5 text-sm" data-testid="bulk-done">
            {done.map((o) => (
              <li key={o.person.id}>
                {o.person.name}
                {o.note ? <span className="text-text-muted">: {o.note}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {not.length > 0 ? (
        <section>
          <h3 className="mb-1 text-sm font-semibold">Not done ({not.length})</h3>
          <ul className="m-0 max-h-40 list-disc overflow-y-auto pl-5 text-sm" data-testid="bulk-refused">
            {not.map((o) => (
              <li key={o.person.id}>
                <b>{o.person.name}</b>: {o.note}
              </li>
            ))}
          </ul>
          <p className="mt-1 text-sm text-text-muted">They stay selected.</p>
        </section>
      ) : null}
      {children}
      <div className="flex justify-end">
        <button type="button" className={primaryButton} onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}

type DialogProps = { picked: Person[]; onClose: () => void; onDone: (doneIds: string[]) => void };

export function MoveDialog({ picked, stages, onClose, onDone }: DialogProps & { stages: Stage[] }) {
  const [stageId, setStageId] = useState("");
  const [reason, setReason] = useState("");
  const { progress, outcomes, run } = useRun(onDone);
  useUnsavedGuard((stageId !== "" || reason.trim() !== "") && !progress && !outcomes, "Discard this unsaved move?");
  const stage = stages.find((s) => s.id === stageId);
  return (
    <Dialog open onClose={() => (progress ? undefined : onClose())} title={outcomes ? "Move to stage: done" : `Move ${people(picked.length)}`} testId="bulk-move-dialog">
      {outcomes ? (
        <Results outcomes={outcomes} doneLabel={`Moved to ${stage?.name}`} onClose={onClose} />
      ) : (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!stageId) return;
            void run(picked, async (p) => {
              const result = await bulkMoveAction(p.id, { stageId, reason });
              if (result.ok) return { ok: true };
              const field = result.error.fields?.reason;
              return { ok: false, note: field === "Enter a reason." ? "Moving back needs a reason." : (field ?? result.error.message) };
            });
          }}
        >
          <Names list={picked} />
          <div>
            <label htmlFor="bulk-stage" className="mb-1 block text-sm font-semibold">
              Stage
            </label>
            <select id="bulk-stage" className={inputClass} value={stageId} disabled={progress !== null} onChange={(e) => setStageId(e.target.value)}>
              <option value="">Choose a stage</option>
              {stages.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="bulk-reason" className="mb-1 block text-sm font-semibold">
              Reason or note
            </label>
            <textarea id="bulk-reason" rows={3} maxLength={1000} className={inputClass} value={reason} disabled={progress !== null} onChange={(e) => setReason(e.target.value)} />
            <p className="mt-1 text-sm text-text-muted">Optional going forward (up to 300 characters). Required for anyone who would move back. Saved in each history.</p>
          </div>
          <Footer progress={progress} verb="Moving" onClose={onClose}>
            <button type="submit" className={primaryButton} disabled={progress !== null || stageId === ""}>
              Move {picked.length}
            </button>
          </Footer>
        </form>
      )}
    </Dialog>
  );
}

function Footer({ progress, verb, onClose, children }: { progress: { at: number; of: number } | null; verb: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {progress ? (
        <p role="status" className="mr-auto text-sm tabular-nums">
          {verb} {progress.at} of {progress.of}… Keep this page open.
        </p>
      ) : null}
      <button type="button" className={textButton} disabled={progress !== null} onClick={onClose}>
        Cancel
      </button>
      {children}
    </div>
  );
}

export function DeclineDialog({ picked, roleId, canSend, onClose, onDone }: DialogProps & { roleId: string; canSend: boolean }) {
  const [reason, setReason] = useState("");
  const { progress, outcomes, run } = useRun(onDone);
  useUnsavedGuard(reason.trim() !== "" && !progress && !outcomes, "Discard your unsaved reason?");
  return (
    <Dialog open onClose={() => (progress ? undefined : onClose())} title={outcomes ? "Decline: done" : `Decline ${people(picked.length)}`} testId="bulk-decline-dialog">
      {outcomes ? (
        <Results outcomes={outcomes} doneLabel="Declined" onClose={onClose}>
          {outcomes.some((o) => o.ok) ? (
            <p className="text-sm" data-testid="bulk-tell">
              Nobody has been told yet.{" "}
              {canSend ? (
                <Link href={`/roles/${roleId}/decisions`} className={link}>
                  Send decision messages
                </Link>
              ) : null}
            </p>
          ) : null}
        </Results>
      ) : (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!reason.trim()) return;
            void run(picked, async (p) => {
              const result = await bulkDeclineAction(p.id, reason);
              return result.ok ? { ok: true } : { ok: false, note: result.error.fields?.reason ?? result.error.message };
            });
          }}
        >
          <p className="text-sm">No email is sent. You can send decision messages afterwards.</p>
          <Names list={picked} testId="bulk-names" />
          <div>
            <label htmlFor="bulk-decline-reason" className="mb-1 block text-sm font-semibold">
              Reason
            </label>
            <textarea id="bulk-decline-reason" rows={3} maxLength={1000} className={inputClass} value={reason} disabled={progress !== null} onChange={(e) => setReason(e.target.value)} />
            <p className="mt-1 text-sm text-text-muted">Required. The same reason is saved in each history.</p>
          </div>
          <Footer progress={progress} verb="Declining" onClose={onClose}>
            <button type="submit" className={button({ variant: "danger" })} disabled={progress !== null || reason.trim() === ""}>
              Decline {picked.length}
            </button>
          </Footer>
        </form>
      )}
    </Dialog>
  );
}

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
      const { status, messageId } = result.data;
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
