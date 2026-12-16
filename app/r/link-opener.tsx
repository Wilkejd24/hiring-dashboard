"use client";

import { useEffect, useRef, useState } from "react";
import { NO_SESSION_TEXT, THROTTLED_TEXT } from "../(review)/dead-link-text";
import { DeadLink, reviewPrimaryButton, reviewTitle } from "../(review)/review-ui";

type State = "opening" | "dead" | "reopen" | "throttled" | "failed";

/** Set while a token is being posted, so a reload after a failure (no fragment any more) says to reopen the email link. */
const TRYING = "review-link-trying";
function remember(on: boolean) {
  try {
    if (on) window.sessionStorage.setItem(TRYING, "1");
    else window.sessionStorage.removeItem(TRYING);
  } catch {
    // Storage blocked: the reload shows the dead-link page instead.
  }
}
function wasTrying(): boolean {
  try {
    return window.sessionStorage.getItem(TRYING) === "1";
  } catch {
    return false;
  }
}

/**
 * Reads the token from `location.hash` and removes it at once with
 * `history.replaceState` (T4), keeping it in memory so "Try again" works,
 * then posts it to `/r/open` (same origin, JSON) and goes to the returned
 * `/review/<linkId>`. No token: the dead-link page, or "open the link from
 * your email again" for a reload after a failed try.
 */
export function LinkOpener() {
  const token = useRef<string | null>(null);
  const started = useRef(false);
  const [state, setState] = useState<State>("opening");

  async function open() {
    if (!token.current) {
      setState(wasTrying() ? "reopen" : "dead");
      remember(false);
      return;
    }
    remember(true);
    setState("opening");
    try {
      const response = await fetch("/r/open", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: token.current }),
        credentials: "same-origin",
        cache: "no-store",
      });
      const body = (await response.json().catch(() => null)) as { ok?: boolean; next?: string } | null;
      if (response.ok && body?.ok && typeof body.next === "string" && body.next.startsWith("/review/")) {
        remember(false);
        window.location.replace(body.next);
        return;
      }
      if (response.status < 500) remember(false);
      setState(response.status === 429 ? "throttled" : response.status >= 500 ? "failed" : "dead");
    } catch {
      setState("failed");
    }
  }

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const hash = window.location.hash.replace(/^#/, "");
    // The token never stays in the address bar or history (T4).
    if (hash) window.history.replaceState(null, "", window.location.pathname);
    token.current = hash || null;
    void open();
  }, []);

  if (state === "dead") return <DeadLink />;
  if (state === "reopen") {
    return (
      <section className="rounded-(--radius-lg) border border-border bg-surface p-5" data-testid="no-session">
        <h2 className={reviewTitle}>Link not working</h2>
        <p className="mt-3">{NO_SESSION_TEXT}</p>
      </section>
    );
  }
  if (state === "throttled") {
    return (
      <section className="rounded-(--radius-lg) border border-border bg-surface p-5" data-testid="throttled">
        <h2 className={reviewTitle}>Link not working</h2>
        <p className="mt-3">{THROTTLED_TEXT}</p>
      </section>
    );
  }
  if (state === "failed") {
    return (
      <section className="rounded-(--radius-lg) border border-border bg-surface p-5" data-testid="open-failed">
        <h2 className={reviewTitle}>Couldn&apos;t open the link</h2>
        <p className="mt-3">Check your connection and try again.</p>
        <button type="button" className={`${reviewPrimaryButton} mt-4`} onClick={() => void open()}>
          Try again
        </button>
      </section>
    );
  }
  return (
    <p role="status" className="text-base" data-testid="opening-link">
      Opening the link…
    </p>
  );
}
