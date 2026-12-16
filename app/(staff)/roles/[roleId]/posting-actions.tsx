"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ExternalLink, Link as LinkIcon } from "@/app/ui/icons";
import { announceSaved, Dialog, secondaryButton } from "../ui";

/**
 * Story 11.1 (E11-REQ-04, D12): View posting and Copy link for an Open role that
 * takes applications online. The caller decides when to show it (`isListed`).
 */
export function PostingActions({ roleId }: { roleId: string }) {
  const [copied, setCopied] = useState(false);
  const [fallback, setFallback] = useState<string | null>(null);
  const timer = useRef<number | null>(null);
  const field = useRef<HTMLInputElement>(null);

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );
  useEffect(() => {
    if (fallback !== null) field.current?.select();
  }, [fallback]);

  async function copy() {
    const url = `${window.location.origin}/jobs/${roleId}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      setFallback(url);
      return;
    }
    setCopied(true);
    announceSaved("Link copied");
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 4000);
  }

  return (
    <>
      <a href={`/jobs/${roleId}`} target="_blank" rel="noopener" className={secondaryButton} data-testid="view-posting">
        <ExternalLink size={16} />
        <span>
          View posting<span className="sr-only"> (opens in a new tab)</span>
        </span>
      </a>
      <button type="button" onClick={copy} className={secondaryButton} data-testid="copy-posting-link">
        {copied ? <Check size={16} /> : <LinkIcon size={16} />}
        {copied ? "Copied" : "Copy link"}
      </button>
      <Dialog open={fallback !== null} onClose={() => setFallback(null)} title="Copy this link" testId="copy-link-dialog">
        <input
          ref={field}
          readOnly
          value={fallback ?? ""}
          aria-label="Link to the posting"
          onFocus={(e) => e.currentTarget.select()}
          className="block min-h-9 w-full rounded-(--radius) border border-border bg-surface px-3 text-sm text-text max-[759px]:min-h-11 max-[759px]:text-base"
        />
        <div className="mt-4 flex justify-end">
          <button type="button" onClick={() => setFallback(null)} className={secondaryButton}>
            Close
          </button>
        </div>
      </Dialog>
    </>
  );
}
