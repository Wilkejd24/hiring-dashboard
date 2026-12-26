"use client";

import { Card } from "@/components/display/card";
import { EmptyState } from "@/components/display/empty-state";
import { Inbox } from "@/components/icons/icons";
import { useState, useTransition } from "react";
import type { WriteupView } from "@/data/access/candidates";
import { WRITEUP_PART_LABELS, writeupParts, type WriteupPart } from "@/data/hiring/model";
import { formatDayTime } from "@/components/formatting/format";
import { draftWriteupAction, saveWriteupAction, type WriteupDraftResult, type WriteupResult } from "../../../writeup-actions";
import { announceSaved } from "@/components/display/saved-message";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { inputClass, primaryButton, secondaryButton, textButton } from "@/components/controls/styles";
import { useUnsavedGuard } from "@/components/unsaved-work/leaving";

const SAVE_FAILED = "Couldn't save. Check your connection and try again.";
const DISCARD = "Discard your unsaved writeup?";
const REPLACE_WITH_DRAFT = "Replace what you've typed with an AI draft?";
const DRAFT_FAILED = "The draft didn't work. Try again, or write it yourself.";

type Texts = Record<WriteupPart, string>;
type Newer = { version: number; texts: Texts; updatedBy: string; updatedAt: Date | null };

const EMPTY: Texts = { summary: "", strengths: "", concerns: "", questions: "" };
const textsOf = (w: WriteupView | null): Texts =>
  w ? { summary: w.summary, strengths: w.strengths, concerns: w.concerns, questions: w.questions } : EMPTY;
const sameTexts = (a: Texts, b: Texts) => writeupParts.every((p) => a[p] === b[p]);

/** The stored writeup a `conflict` refusal carries in its details (E03-REQ-05). */
function newerFrom(details: Record<string, string> | undefined): Newer | null {
  if (!details?.version) return null;
  return {
    version: Number(details.version),
    texts: { summary: details.summary ?? "", strengths: details.strengths ?? "", concerns: details.concerns ?? "", questions: details.questions ?? "" },
    updatedBy: details.updatedBy ?? "Someone",
    updatedAt: details.updatedAt ? new Date(details.updatedAt) : null,
  };
}

/**
 * E03-REQ-01..07: the candidate writeup, first in the profile's right column.
 * Everyone who views the profile reads it; `canWrite` (`writeup.manage`,
 * hiring manager and admin) shows Write or Edit. A save from a stale copy is
 * refused and shows the newer text, with "Use the newer text" to continue from it.
 * Story 3.2: `aiAvailable` (a key is set and the user may write) adds Draft
 * with AI, which fills the four texts without saving; the next Save records
 * "drafted with AI" in the history (E03-REQ-08..13).
 */
export function WriteupCard({
  applicationId,
  writeup,
  canWrite,
  aiAvailable = false,
}: {
  applicationId: string;
  writeup: WriteupView | null;
  canWrite: boolean;
  aiAvailable?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [start, setStart] = useState<Texts>(EMPTY);
  const [draft, setDraft] = useState<Texts>(EMPTY);
  const [baseVersion, setBaseVersion] = useState(0);
  const [error, setError] = useState<{ message: string; fields?: Record<string, string> } | null>(null);
  const [newer, setNewer] = useState<Newer | null>(null);
  const [pending, startTransition] = useTransition();
  const [drafting, startDrafting] = useTransition();
  /** The editor's text came from an AI draft (E03-REQ-11); kept until saved or cancelled. */
  const [draftedWithAi, setDraftedWithAi] = useState(false);
  useUnsavedGuard(editing && !sameTexts(draft, start) && !pending, DISCARD);

  function edit() {
    const texts = textsOf(writeup);
    setStart(texts);
    setDraft(texts);
    setBaseVersion(writeup?.version ?? 0);
    setError(null);
    setNewer(null);
    setDraftedWithAi(false);
    setEditing(true);
    return texts;
  }

  function cancel() {
    setEditing(false);
    setError(null);
    setNewer(null);
    setDraftedWithAi(false);
  }

  /** E03-REQ-08, 13: fills the four texts with an AI draft; on failure the editor's text stays. */
  function draftWithAi(current: Texts) {
    // Replacing text in the editor asks first; Cancel keeps it.
    if (writeupParts.some((p) => current[p].trim() !== "") && !window.confirm(REPLACE_WITH_DRAFT)) return;
    setError(null);
    setNewer(null);
    startDrafting(async () => {
      let result: WriteupDraftResult;
      try {
        result = await draftWriteupAction(applicationId);
      } catch {
        setError({ message: DRAFT_FAILED });
        return;
      }
      if (!result.ok) {
        setError({ message: result.error.message });
        return;
      }
      setDraft(result.data);
      setDraftedWithAi(true);
    });
  }

  function takeNewer() {
    if (!newer) return;
    // Replacing a typed draft asks first, as leaving the page does; Cancel keeps the draft.
    if (!sameTexts(draft, start) && !window.confirm(DISCARD)) return;
    setDraft(newer.texts);
    setStart(newer.texts);
    setBaseVersion(newer.version);
    setNewer(null);
    setError(null);
    // The newer text replaced the AI draft.
    setDraftedWithAi(false);
  }

  function save() {
    setError(null);
    setNewer(null);
    startTransition(async () => {
      let result: WriteupResult;
      try {
        result = await saveWriteupAction(applicationId, { ...draft, baseVersion, draftedWithAi });
      } catch {
        setError({ message: SAVE_FAILED });
        return;
      }
      if (result.ok) {
        // A retried save that had already committed comes back unchanged with the stored version: adopt it.
        setBaseVersion(result.data.version);
        setEditing(false);
        setDraftedWithAi(false);
        announceSaved("Writeup saved");
        return;
      }
      if (result.error.code === "conflict") setNewer(newerFrom(result.error.details));
      setError({ message: result.error.message, fields: result.error.fields });
    });
  }

  return (
    <Card
      title="Writeup"
      data-testid="writeup-card"
      actions={
        canWrite && writeup && !editing ? (
          <button type="button" className={secondaryButton} onClick={edit} disabled={drafting}>
            Edit
          </button>
        ) : null
      }
    >

      {editing ? (
        <form
          className="mt-3 flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          {writeupParts.map((part) => {
            const id = `writeup-${part}-input`;
            const fieldError = error?.fields?.[part];
            return (
              <div key={part}>
                <label htmlFor={id} className="eyebrow mb-1 block">
                  {WRITEUP_PART_LABELS[part]}
                </label>
                <textarea
                  id={id}
                  rows={4}
                  value={draft[part]}
                  readOnly={drafting}
                  onChange={(e) => setDraft((d) => ({ ...d, [part]: e.target.value }))}
                  aria-invalid={fieldError ? true : undefined}
                  aria-describedby={fieldError ? `${id}-error` : undefined}
                  className={inputClass}
                />
                <FieldError id={`${id}-error`} message={fieldError} />
              </div>
            );
          })}
          {draftedWithAi ? (
            <p className="m-0 text-[13px] font-semibold text-espresso" data-testid="writeup-ai-note">
              AI draft — check every line before saving.
            </p>
          ) : null}
          {error && !newer && !error.fields ? <ErrorBox>{error.message}</ErrorBox> : null}
          {newer ? (
            <div data-testid="writeup-conflict">
              {/* Only the refusal is announced (role="alert"); the newer text is read on demand. */}
              <ErrorBox>{error?.message}</ErrorBox>
              <div className="mt-2 rounded-md border border-divider px-3 py-2.5 text-sm">
                <p className="m-0 text-text-muted">
                  Newer text by {newer.updatedBy}
                  {newer.updatedAt ? ` · ${formatDayTime(newer.updatedAt)}` : ""}:
                </p>
                <dl className="m-0 mt-2">
                  {writeupParts.map((part) => (
                    <div key={part} className="mt-2">
                      <dt className="eyebrow">{WRITEUP_PART_LABELS[part]}</dt>
                      <dd className="m-0 whitespace-pre-wrap break-words" data-testid={`writeup-newer-${part}`}>
                        {newer.texts[part] || <span className="text-text-muted">Nothing written.</span>}
                      </dd>
                    </div>
                  ))}
                </dl>
                <div className="mt-3">
                  <button type="button" className={secondaryButton} onClick={takeNewer}>
                    Use the newer text
                  </button>
                </div>
              </div>
            </div>
          ) : null}
          <div className="flex flex-wrap justify-end gap-2">
            {aiAvailable ? (
              <button type="button" className={`${secondaryButton} mr-auto`} onClick={() => draftWithAi(draft)} disabled={drafting || pending}>
                {drafting ? "Drafting…" : "Draft with AI"}
              </button>
            ) : null}
            <button type="button" className={textButton} onClick={cancel} disabled={drafting}>
              Cancel
            </button>
            <button type="submit" className={primaryButton} disabled={pending || drafting}>
              {pending ? "Save…" : "Save"}
            </button>
          </div>
        </form>
      ) : writeup ? (
        <>
          {writeupParts.map((part) => (
            <section key={part} className="mt-3">
              <h5 className="eyebrow m-0">{WRITEUP_PART_LABELS[part]}</h5>
              <p className="m-0 mt-1 whitespace-pre-wrap break-words text-base" data-testid={`writeup-${part}`}>
                {writeup[part] || <span className="text-text-muted">Nothing written yet.</span>}
              </p>
            </section>
          ))}
          <p className="m-0 mt-3 text-[13px] font-semibold text-text-muted" data-testid="writeup-last-changed">
            Last changed by {writeup.updatedByName} · {formatDayTime(writeup.updatedAt)}
          </p>
        </>
      ) : (
        <EmptyState
          icon={<Inbox size={20} />}
          title={<span data-testid="writeup-empty">No writeup yet.</span>}
          action={
            canWrite ? (
              <span className="flex flex-wrap justify-center gap-2">
                {aiAvailable ? (
                  <button type="button" className={secondaryButton} onClick={() => draftWithAi(edit())} disabled={drafting}>
                    Draft with AI
                  </button>
                ) : null}
                <button type="button" className={primaryButton} onClick={edit} disabled={drafting}>
                  Write
                </button>
              </span>
            ) : null
          }
        />
      )}
    </Card>
  );
}
