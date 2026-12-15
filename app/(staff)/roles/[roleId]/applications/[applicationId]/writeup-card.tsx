"use client";

import { useState, useTransition } from "react";
import type { WriteupView } from "@/src/access/candidates";
import { WRITEUP_PART_LABELS, writeupParts, type WriteupPart } from "@/src/hiring/model";
import { formatDayTime } from "../../../../format";
import { saveWriteupAction, type WriteupResult } from "../../../actions";
import { announceSaved, ErrorBox, FieldError, inputClass, primaryButton, secondaryButton, textButton, useUnsavedGuard } from "../../../ui";

const SAVE_FAILED = "Couldn't save. Check your connection and try again.";
const DISCARD = "Discard your unsaved writeup?";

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
 */
export function WriteupCard({ applicationId, writeup, canWrite }: { applicationId: string; writeup: WriteupView | null; canWrite: boolean }) {
  const [editing, setEditing] = useState(false);
  const [start, setStart] = useState<Texts>(EMPTY);
  const [draft, setDraft] = useState<Texts>(EMPTY);
  const [baseVersion, setBaseVersion] = useState(0);
  const [error, setError] = useState<{ message: string; fields?: Record<string, string> } | null>(null);
  const [newer, setNewer] = useState<Newer | null>(null);
  const [pending, startTransition] = useTransition();
  useUnsavedGuard(editing && !sameTexts(draft, start), DISCARD);

  function edit() {
    const texts = textsOf(writeup);
    setStart(texts);
    setDraft(texts);
    setBaseVersion(writeup?.version ?? 0);
    setError(null);
    setNewer(null);
    setEditing(true);
  }

  function cancel() {
    setEditing(false);
    setError(null);
    setNewer(null);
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
  }

  function save() {
    setError(null);
    setNewer(null);
    startTransition(async () => {
      let result: WriteupResult;
      try {
        result = await saveWriteupAction(applicationId, { ...draft, baseVersion });
      } catch {
        setError({ message: SAVE_FAILED });
        return;
      }
      if (result.ok) {
        // A retried save that had already committed comes back unchanged with the stored version: adopt it.
        setBaseVersion(result.data.version);
        setEditing(false);
        announceSaved("Writeup saved");
        return;
      }
      if (result.error.code === "conflict") setNewer(newerFrom(result.error.details));
      setError({ message: result.error.message, fields: result.error.fields });
    });
  }

  return (
    <div className="order-1 rounded-lg border border-alabaster bg-white p-5" data-testid="writeup-card">
      <div className="flex items-center justify-between gap-2">
        <h4 className="m-0">Writeup</h4>
        {canWrite && writeup && !editing ? (
          <button type="button" className={secondaryButton} onClick={edit}>
            Edit
          </button>
        ) : null}
      </div>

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
                  onChange={(e) => setDraft((d) => ({ ...d, [part]: e.target.value }))}
                  aria-invalid={fieldError ? true : undefined}
                  aria-describedby={fieldError ? `${id}-error` : undefined}
                  className={inputClass}
                />
                <FieldError id={`${id}-error`} message={fieldError} />
              </div>
            );
          })}
          {error && !newer && !error.fields ? <ErrorBox>{error.message}</ErrorBox> : null}
          {newer ? (
            <div data-testid="writeup-conflict">
              {/* Only the refusal is announced (role="alert"); the newer text is read on demand. */}
              <ErrorBox>{error?.message}</ErrorBox>
              <div className="mt-2 rounded-md border border-alabaster px-3 py-2.5 text-sm">
                <p className="m-0 text-[#5e5b58]">
                  Newer text by {newer.updatedBy}
                  {newer.updatedAt ? ` · ${formatDayTime(newer.updatedAt)}` : ""}:
                </p>
                <dl className="m-0 mt-2">
                  {writeupParts.map((part) => (
                    <div key={part} className="mt-2">
                      <dt className="eyebrow">{WRITEUP_PART_LABELS[part]}</dt>
                      <dd className="m-0 whitespace-pre-wrap break-words" data-testid={`writeup-newer-${part}`}>
                        {newer.texts[part] || <span className="text-[#6d6a66]">Nothing written.</span>}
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
          <div className="flex justify-end gap-2">
            <button type="button" className={textButton} onClick={cancel}>
              Cancel
            </button>
            <button type="submit" className={primaryButton} disabled={pending}>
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
                {writeup[part] || <span className="text-[#6d6a66]">Nothing written yet.</span>}
              </p>
            </section>
          ))}
          <p className="m-0 mt-3 text-[13px] font-semibold text-[#6d6a66]" data-testid="writeup-last-changed">
            Last changed by {writeup.updatedByName} · {formatDayTime(writeup.updatedAt)}
          </p>
        </>
      ) : (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <p className="m-0 text-sm text-[#6d6a66]" data-testid="writeup-empty">
            No writeup yet.
          </p>
          {canWrite ? (
            <button type="button" className={primaryButton} onClick={edit}>
              Write
            </button>
          ) : null}
        </div>
      )}
    </div>
  );
}
