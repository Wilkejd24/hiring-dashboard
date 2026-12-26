"use client";

import { useEffect, useState } from "react";
import Link from "@/components/controls/link";

// The short "Saved" message at the bottom of the screen, and the way any component asks for it.

const SAVED_EVENT = "hiring:saved";

/** An optional next step offered in the saved message. */
export type SavedAction = { href: string; label: string } | { run: () => void; label: string };

type Shown = { text: string; action?: SavedAction; key: number };
const ACTION_MS = 12_000;
const leftOf = (m: Shown) => m.key + (m.action ? ACTION_MS : 4000) - Date.now();
let offered: Shown | null = null;

/** E02-UX-100a: shows the short saved message (any component; the page's SavedMessage displays it). */
export function announceSaved(message: string, action?: SavedAction, /** Shown again by the next page piece that shows messages: the row it is about may take the first with it. */ keep = false) {
  offered = keep ? { text: message, action, key: Date.now() } : null;
  window.dispatchEvent(new CustomEvent<{ text: string; action?: SavedAction }>(SAVED_EVENT, { detail: { text: message, action } }));
}

/**
 * E02-UX-100a, Component patterns "Saved message": bottom-center, Charcoal,
 * white text, 4 seconds (12 with a next step to press), announced politely.
 * Mount once per page.
 */
export function SavedMessage() {
  const [message, setMessage] = useState<Shown | null>(() => (offered && leftOf(offered) > 0 ? offered : null));
  useEffect(() => {
    const onSaved = (e: Event) => setMessage({ ...(e as CustomEvent<{ text: string; action?: SavedAction }>).detail, key: Date.now() });
    window.addEventListener(SAVED_EVENT, onSaved);
    return () => window.removeEventListener(SAVED_EVENT, onSaved);
  }, []);
  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(null), Math.max(0, leftOf(message)));
    return () => window.clearTimeout(timer);
  }, [message]);
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 z-50 flex justify-center px-4" style={{ bottom: "calc(1.5rem + var(--tabbar-h))" }}>
      {message ? (
        <p key={message.key} className="ui-toast flex flex-wrap items-center justify-center gap-x-3 rounded-(--radius) bg-inverse px-4 py-2.5 text-sm font-semibold text-on-inverse shadow-pop" data-testid="saved-message">
          {message.text}
          {message.action && "run" in message.action ? (
            <button
              type="button"
              className="pointer-events-auto inline-flex items-center underline underline-offset-4 max-[759px]:min-h-11 max-[759px]:px-2"
              onClick={() => {
                const { action } = message;
                offered = null;
                setMessage(null);
                if (action && "run" in action) action.run();
              }}
            >
              {message.action.label}
            </button>
          ) : message.action ? (
            <Link href={message.action.href} className="pointer-events-auto inline-flex items-center text-on-inverse underline underline-offset-4 max-[759px]:min-h-11">
              {message.action.label}
            </Link>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}
