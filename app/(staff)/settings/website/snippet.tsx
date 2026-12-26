"use client";

import { useId, useRef, useState } from "react";
import { Check } from "@/components/icons/icons";
import { button, textarea } from "@/components/controls/styles";

/**
 * E13-REQ-13: one labelled, read-only snippet with a Copy button. On success
 * the button reads "Copied" for 4 seconds and the status line announces it
 * politely. When the clipboard fails the text is selected for a hand copy.
 */
export function Snippet({ label, hint, value, testId }: { label: string; hint?: string; value: string; testId: string }) {
  const id = useId();
  const area = useRef<HTMLTextAreaElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);

  async function copy() {
    if (timer.current) clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(value);
      setFailed(false);
      setCopied(true);
      timer.current = setTimeout(() => setCopied(false), 4000);
    } catch {
      setCopied(false);
      setFailed(true);
      area.current?.focus();
      area.current?.select();
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      {hint ? (
        <p id={`${id}-hint`} className="m-0 text-sm text-text-muted">
          {hint}
        </p>
      ) : null}
      <textarea
        ref={area}
        id={id}
        readOnly
        rows={3}
        value={value}
        aria-describedby={hint ? `${id}-hint` : undefined}
        data-testid={testId}
        className={`${textarea} font-mono text-[13px]`}
        onFocus={(e) => e.currentTarget.select()}
      />
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={copy} className={button({ variant: "secondary" })} data-testid={`${testId}-copy`}>
          {copied ? <Check size={16} aria-hidden="true" /> : null}
          {copied ? "Copied" : `Copy ${label.toLowerCase()}`}
        </button>
        <span role="status" className="text-sm text-text-muted">
          {copied ? "Copied" : failed ? "Copy did not work. The text is selected: press Ctrl+C (Cmd+C on a Mac)." : ""}
        </span>
      </div>
    </div>
  );
}
