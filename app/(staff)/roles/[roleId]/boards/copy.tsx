"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check } from "@/components/icons/icons";
import { announceSaved } from "@/components/display/saved-message";
import { secondaryButton } from "@/components/controls/styles";

/** Copies text (and optionally html); false when the browser refuses. */
async function copyToClipboard(text: string, html: string | null): Promise<boolean> {
  try {
    if (html !== null && typeof ClipboardItem !== "undefined" && navigator.clipboard.write) {
      try {
        await navigator.clipboard.write([new ClipboardItem({ "text/html": new Blob([html], { type: "text/html" }), "text/plain": new Blob([text], { type: "text/plain" }) })]);
      } catch {
        await navigator.clipboard.writeText(text);
      }
    } else {
      await navigator.clipboard.writeText(text);
    }
    return true;
  } catch {
    return false;
  }
}

/** `shown` goes on the element holding the text: if copying is refused it is selected, to be copied by hand. */
export function useCopy(value: string, html: string | null = null) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const shown = useRef<HTMLDivElement>(null);
  // In an effect, so text that only appears on failure is there to be selected.
  useEffect(() => {
    if (!failed || !shown.current) return;
    const range = document.createRange();
    range.selectNodeContents(shown.current);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  }, [failed]);
  async function copy() {
    const done = await copyToClipboard(value, html);
    setFailed(!done);
    setCopied(done);
    if (done) {
      announceSaved("Copied");
      window.setTimeout(() => setCopied(false), 4000);
    }
  }
  return { copied, failed, shown, copy };
}

export function CopyFailed() {
  return (
    <p role="status" className="text-[13px] text-text-muted">
      Copying didn&apos;t work here. The text is selected: copy it by hand.
    </p>
  );
}

export function CopyButton({ copied, onClick, disabled, testId, children = "Copy", label }: { copied: boolean; onClick: () => void; disabled?: boolean; testId: string; children?: ReactNode; label: string }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={secondaryButton} data-testid={testId}>
      {copied ? <Check size={16} /> : null}
      {copied ? "Copied" : children}
      <span className="sr-only"> {label}</span>
    </button>
  );
}
