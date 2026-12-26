"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { formatFileSize } from "@/data/core/document-types";
import { reviewPrimaryButton, reviewSecondaryButton, reviewTitle } from "../../review-ui";
import { nameAction, reviewDocumentLinkAction, type NameState } from "./actions";

/** Re-issues the viewer cookie once per page view (AD-26), without re-rendering the page. */
export function KeepViewer({ linkId }: { linkId: string }) {
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    void fetch(`/review/${linkId}/session`, { method: "POST", credentials: "same-origin", cache: "no-store" }).catch(() => undefined);
  }, [linkId]);
  return null;
}

/** On the dead-link and no-session pages: clears the link's cookies (AD-25). */
export function ForgetLink({ linkId }: { linkId: string }) {
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    void fetch(`/review/${linkId}/session`, { method: "DELETE", credentials: "same-origin", cache: "no-store" }).catch(() => undefined);
  }, [linkId]);
  return null;
}

/** E03-REQ-26: the name step. Nothing about a candidate is shown before it. */
export function NameStep({ linkId }: { linkId: string }) {
  const [state, action, pending] = useActionState<NameState, FormData>(nameAction.bind(null, linkId), null);
  return (
    <section className="rounded-(--radius-lg) border border-border bg-surface p-5" data-testid="name-step">
      <h2 className={reviewTitle}>Before you read</h2>
      <p className="mt-3">
        Type your name. The hiring manager sees who opened this link and when. Please don&apos;t forward the link.
      </p>
      <form action={action} className="mt-4 flex flex-col gap-3">
        <div>
          <label htmlFor="viewer-name" className="eyebrow mb-1 block">
            Your name
          </label>
          <input
            id="viewer-name"
            name="name"
            autoComplete="name"
            maxLength={80}
            required
            aria-invalid={state ? true : undefined}
            aria-describedby={state ? "viewer-name-error" : undefined}
            className="min-h-11 w-full rounded-(--radius) border border-border bg-surface px-3 py-2 text-base text-text placeholder:text-text-muted hover:border-border-strong focus:border-brand aria-[invalid=true]:border-danger-solid"
          />
          {state ? (
            <p id="viewer-name-error" role="alert" className="mt-1 border-l-4 border-danger-solid pl-2 text-sm font-semibold">
              {state.message}
            </p>
          ) : null}
        </div>
        <div>
          <button type="submit" className={reviewPrimaryButton} disabled={pending}>
            {pending ? "Continue…" : "Continue"}
          </button>
        </div>
      </form>
    </section>
  );
}

type Doc = { id: string; fileName: string; mediaType: string; sizeBytes: number };

/** E03-REQ-29: Open (preview) and Download through a 5-minute file link. */
export function ReviewDocuments({ linkId, documents }: { linkId: string; documents: Doc[] }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function go(documentId: string, disposition: "inline" | "attachment") {
    setError(null);
    setBusy(`${documentId}:${disposition}`);
    try {
      const result = await reviewDocumentLinkAction(linkId, documentId, disposition);
      if (result.ok) {
        window.location.assign(result.url);
        return;
      }
      if (result.dead) {
        window.location.reload();
        return;
      }
      setError(result.message);
    } catch {
      setError("Couldn't open this document. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  if (documents.length === 0) return <p className="mt-2 text-[15px] text-text-muted">No documents.</p>;
  return (
    <>
      <ul className="mt-2" data-testid="review-documents">
        {documents.map((d) => (
          <li key={d.id} className="flex flex-col gap-2 border-b border-border py-3 last:border-b-0 sm:flex-row sm:items-center sm:justify-between" data-testid="review-document">
            <span className="min-w-0 break-words">
              <b className="break-all font-semibold">{d.fileName}</b> <span className="text-sm text-text-muted tabular-nums">{formatFileSize(d.sizeBytes)}</span>
            </span>
            <span className="flex gap-2">
              <button type="button" className={reviewSecondaryButton} disabled={busy !== null} onClick={() => void go(d.id, "inline")}>
                Open
              </button>
              <button type="button" className={reviewSecondaryButton} disabled={busy !== null} onClick={() => void go(d.id, "attachment")}>
                Download
              </button>
            </span>
          </li>
        ))}
      </ul>
      {error ? (
        <p role="alert" className="mt-2 border-l-4 border-danger-solid pl-2 text-sm font-semibold">
          {error}
        </p>
      ) : null}
    </>
  );
}
