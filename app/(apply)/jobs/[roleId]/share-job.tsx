"use client";

import { useEffect, useRef, useState } from "react";
import { Share2 } from "@/components/icons/icons";
import { button } from "@/components/controls/styles";

/**
 * E12-REQ-15: "Share this job" on the public job page. Uses the device's share
 * sheet where there is one; otherwise copies the link and says so. If the
 * clipboard is refused, the link is shown in a field, selected, to copy by hand.
 * No tracking parameters and no third-party scripts.
 */
export function ShareJob({ roleId, title, className = "" }: { roleId: string; title: string; className?: string }) {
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
    if (fallback !== null) {
      field.current?.focus();
      field.current?.select();
    }
  }, [fallback]);

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      setFallback(url);
      return;
    }
    setFallback(null);
    setCopied(true);
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 4000);
  }

  async function share() {
    const url = `${window.location.origin}/jobs/${roleId}`;
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: `${title} · Christ Community Church`, url });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return; // cancelled
      }
    }
    await copy(url);
  }

  return (
    <div className={className} data-testid="share-job">
      <button type="button" onClick={() => void share()} className={`${button({ variant: "secondary" })} min-h-11 w-full text-base`}>
        <Share2 size={16} />
        Share this job
      </button>
      <p role="status" className={copied ? "mt-1 text-sm text-text-muted" : "sr-only"}>
        {copied ? "Link copied" : ""}
      </p>
      {fallback !== null ? (
        <input
          ref={field}
          readOnly
          value={fallback}
          aria-label="Link to this job"
          onFocus={(e) => e.currentTarget.select()}
          className="mt-1 block min-h-11 w-full rounded-(--radius) border border-border bg-surface px-3 text-base text-text"
        />
      ) : null}
    </div>
  );
}
