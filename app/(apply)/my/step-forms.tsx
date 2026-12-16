"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { acceptsResultFileByName } from "@/src/core/document-types";
import { VIDEO_FIELDS, VIDEO_NOTE_MAX, VIDEO_URL_MAX } from "@/src/hiring/answers";
import { assessmentFileField, assessmentKeys } from "@/src/hiring/assessments";
import { BODY_TOO_LARGE, filesTooLarge } from "@/src/hiring/intake-form";
import { FILE_UNREADABLE, unreadableFileFields } from "@/src/hiring/form-files";
import { AssessmentFields, assessmentValues, dropEmptyFiles } from "../assessment-fields";
import { readDraft, writeDraft } from "./drafts";

/**
 * E04-REQ-30, 33, 34: the intro video and assessments steps on the
 * applicant's own page. Text typed is kept on the device as for the
 * questionnaire (keyed by application and step, at most 7 days, cleared once
 * sent or refused as final); files are never kept. Sent is final (D9).
 */

type Answer = { ok: true } | { ok: false; error: { code: string; message: string; fields?: Record<string, string> } };

const input = "block min-h-11 w-full rounded-(--radius) border border-border bg-surface px-3 py-2 text-base text-text placeholder:text-text-muted hover:border-border-strong focus:border-brand aria-[invalid=true]:border-danger-solid";
const submitClass =
  "min-h-11 w-full rounded-(--radius) border border-accent bg-accent px-4 text-base font-semibold text-white enabled:hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto";

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="mt-1 border-l-4 border-danger-solid pl-2 text-sm font-semibold text-text">
      {message}
    </p>
  );
}

function FormError({ message, testId }: { message: string | null; testId: string }) {
  if (!message) return null;
  return (
    <div role="alert" className="rounded-(--radius) border border-l-4 border-danger-solid bg-danger-bg px-3 py-2.5 text-sm" data-testid={testId}>
      {message}
    </div>
  );
}

/** Restores drafted text into the form's empty fields; returns the names restored. */
function restore(form: HTMLFormElement | null, draft: Record<string, string>): string[] {
  const restored: string[] = [];
  for (const [name, value] of Object.entries(draft)) {
    const el = form?.elements.namedItem(name);
    if ((el instanceof HTMLInputElement && el.type !== "file") || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) {
      if (el.value === "" && typeof value === "string") {
        el.value = value;
        restored.push(name);
      }
    }
  }
  return restored;
}

/** Posts one step and handles the shared answers: ok refreshes, 409 drops the draft (it can never be sent). */
function useStepSubmit(applicationId: string, stepId: string) {
  const router = useRouter();
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function send(init: RequestInit, failed: string) {
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/my/steps/${stepId}`, { method: "POST", ...init });
      const answer = (await response.json().catch(() => null)) as Answer | null;
      if (answer?.ok) {
        writeDraft(applicationId, stepId, null);
        setFields({});
        router.refresh();
        return;
      }
      if (response.status === 409) {
        writeDraft(applicationId, stepId, null);
        router.refresh();
      }
      setFields(answer?.error.fields ?? {});
      setError(answer?.error.message ?? failed);
    } catch {
      setError("We couldn't send this step. If you attached a file from iCloud, save it to this device first and try again. Otherwise check your connection. What you typed is kept on this device.");
    } finally {
      setPending(false);
    }
  }
  return { fields, setFields, error, setError, pending, send };
}

/** E04-REQ-33 (D10): one `https` link to the applicant's video and an optional note. */
export function VideoForm({ applicationId, stepId }: { applicationId: string; stepId: string }) {
  const form = useRef<HTMLFormElement>(null);
  const { fields, error, pending, send } = useStepSubmit(applicationId, stepId);

  useEffect(() => {
    restore(form.current, readDraft(applicationId, stepId));
  }, [applicationId, stepId]);

  function values() {
    const data = new FormData(form.current ?? undefined);
    return { [VIDEO_FIELDS.url]: String(data.get(VIDEO_FIELDS.url) ?? ""), [VIDEO_FIELDS.note]: String(data.get(VIDEO_FIELDS.note) ?? "") };
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const v = values();
    await send(
      { headers: { "content-type": "application/json" }, body: JSON.stringify({ kind: "intro_video", url: v.url, note: v.note }) },
      "We couldn't send your video link. Try again in a few minutes.",
    );
  }

  const urlId = `video-url-${stepId}`;
  const noteId = `video-note-${stepId}`;
  return (
    <form ref={form} onSubmit={onSubmit} onInput={() => writeDraft(applicationId, stepId, values())} noValidate className="mt-4 flex flex-col gap-4" data-testid="video-form">
      <div>
        <label htmlFor={urlId} className="mb-1 block text-sm font-semibold">
          Link to your video
        </label>
        <input
          id={urlId}
          name={VIDEO_FIELDS.url}
          type="url"
          inputMode="url"
          autoComplete="off"
          placeholder="https://"
          maxLength={VIDEO_URL_MAX}
          required
          className={input}
          aria-invalid={fields.url ? true : undefined}
          aria-describedby={[`${urlId}-hint`, fields.url ? `${urlId}-error` : null].filter(Boolean).join(" ")}
        />
        <p id={`${urlId}-hint`} className="mt-1 text-sm text-text-muted">
          A share link that starts with https:// (for example Loom, YouTube or Vimeo). We open it in a new tab; nothing is uploaded.
        </p>
        <FieldError id={`${urlId}-error`} message={fields.url} />
      </div>
      <div>
        <label htmlFor={noteId} className="mb-1 block text-sm font-semibold">
          Note <span className="font-normal text-text-muted">(optional)</span>
        </label>
        <textarea id={noteId} name={VIDEO_FIELDS.note} rows={3} maxLength={VIDEO_NOTE_MAX} className={input} aria-invalid={fields.note ? true : undefined} aria-describedby={fields.note ? `${noteId}-error` : undefined} />
        <FieldError id={`${noteId}-error`} message={fields.note} />
      </div>
      <p className="text-sm text-text-muted">What you type is kept on this device until you send it. Once sent, it can&apos;t be changed.</p>
      <FormError message={error} testId="video-error" />
      <button type="submit" disabled={pending} className={submitClass}>
        {pending ? "Sending…" : "Send video link"}
      </button>
    </form>
  );
}

const noSubscribe = () => () => {};
const draftCache = new Map<string, Record<string, string>>();
/** One read of the stored draft per step and page load, so the snapshot stays the same object between renders. */
function cachedDraft(applicationId: string, stepId: string): Record<string, string> {
  const key = `${applicationId}:${stepId}`;
  let draft = draftCache.get(key);
  if (!draft) {
    draft = readDraft(applicationId, stepId);
    draftCache.set(key, draft);
  }
  return draft;
}

/** E04-REQ-34 (D2): any of the five assessments, each with an optional result file and notes; one multipart post. */
export function AssessmentsStepForm({ applicationId, stepId }: { applicationId: string; stepId: string }) {
  const form = useRef<HTMLFormElement>(null);
  const { fields, setFields, error, setError, pending, send } = useStepSubmit(applicationId, stepId);

  // The draft lives on this device only: read on the client (null while rendering on the server) and handed to the fields as their starting values.
  const draft = useSyncExternalStore(noSubscribe, () => cachedDraft(applicationId, stepId), () => null);
  // Read again next time the step is shown, so a later draft is not hidden by this one.
  useEffect(() => () => void draftCache.delete(`${applicationId}:${stepId}`), [applicationId, stepId]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !form.current) return;
    const data = new FormData(form.current);
    dropEmptyFiles(data);
    const local: Record<string, string> = {};
    for (const key of assessmentKeys) {
      const file = data.get(assessmentFileField(key));
      if (!(file instanceof File)) continue;
      const check = acceptsResultFileByName(file.name, file.size);
      if (!check.ok) local[assessmentFileField(key)] = check.message;
    }
    if (Object.keys(local).length > 0) {
      setFields(local);
      setError("Check the highlighted fields.");
      return;
    }
    if (filesTooLarge(data)) {
      setFields({});
      setError(BODY_TOO_LARGE);
      return;
    }
    const unreadable = await unreadableFileFields(data);
    if (unreadable.length > 0) {
      setFields(Object.fromEntries(unreadable.map((key) => [key, FILE_UNREADABLE])));
      setError("Check the highlighted fields.");
      return;
    }
    await send({ body: data }, "We couldn't send your assessments. Try again in a few minutes.");
  }

  return (
    <form
      ref={form}
      onSubmit={onSubmit}
      onInput={() => form.current && writeDraft(applicationId, stepId, assessmentValues(form.current))}
      noValidate
      className="mt-4 flex flex-col gap-4"
      data-testid="assessments-form"
    >
      <p className="text-[15px]">Fill in any assessments you have taken. Everything is optional, but send at least one.</p>
      <AssessmentFields key={draft ? "draft" : "blank"} idPrefix={`step-${stepId}`} errors={fields} defaults={draft ?? {}} withFiles withNotes={false} />
      <p className="text-sm text-text-muted">What you type is kept on this device until you send it (files are not). Once sent, it can&apos;t be changed.</p>
      <FormError message={error} testId="assessments-error" />
      <button type="submit" disabled={pending} className={submitClass}>
        {pending ? "Sending…" : "Send assessments"}
      </button>
    </form>
  );
}
