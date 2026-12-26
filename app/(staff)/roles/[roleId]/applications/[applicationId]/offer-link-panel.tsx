"use client";

// Shown after times are saved without an email: the scheduling link and a message to copy.

import { useState } from "react";
import { inputClass, primaryButton, secondaryButton, textButton } from "@/components/controls/styles";

export function OfferLinkPanel({ sent, firstName, onClose }: { sent: { url: string; roleTitle: string }; firstName: string; onClose: () => void }) {
  const [copied, setCopied] = useState<string | null>(null);
  async function copyText(which: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(which);
    } catch {
      setCopied(null);
    }
  }
  const message = `Hi ${firstName}, please pick a time for your ${sent.roleTitle} interview here: ${sent.url}`;
  return (
    <div className="flex flex-col gap-3" data-testid="offer-link-panel">
      <p className="text-base">The times are saved. No email was sent. Send {firstName} this link yourself.</p>
      <input readOnly aria-label="Scheduling link" className={inputClass} value={sent.url} onFocus={(e) => e.currentTarget.select()} data-testid="offer-link" />
      <div className="flex items-center gap-3">
        <button type="button" className={primaryButton} onClick={() => copyText("link", sent.url)} data-testid="offer-copy-link">
          Copy link
        </button>
        {copied === "link" ? <span role="status" className="text-sm font-semibold" data-testid="offer-link-copied">Copied</span> : null}
      </div>
      <label htmlFor="offer-message" className="text-sm font-semibold">Suggested message</label>
      <textarea id="offer-message" readOnly rows={3} className={inputClass} value={message} />
      <div className="flex items-center gap-3">
        <button type="button" className={secondaryButton} onClick={() => copyText("message", message)} data-testid="offer-copy-message">
          Copy message
        </button>
        {copied === "message" ? <span role="status" className="text-sm font-semibold">Copied</span> : null}
      </div>
      <div className="flex justify-end">
        <button type="button" className={textButton} onClick={onClose} data-testid="offer-link-done">
          Done
        </button>
      </div>
    </div>
  );
}
