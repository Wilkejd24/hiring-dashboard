"use client";

import { useEffect, useRef, useState } from "react";
import { THROTTLED_TEXT } from "../(review)/dead-link-text";
import { DeadLink, reviewPrimaryButton, reviewTitle } from "../(review)/review-ui";

type State = "opening" | "dead" | "throttled" | "failed";

/**
 * Reads the token from `location.hash`, posts it to `/r/open` (same origin,
 * JSON), then removes it with `history.replaceState` and goes to the returned
 * `/review/<linkId>`. The fragment stays until that success, so a reload after
 * a failure still has the token. No token: the dead-link page.
 */
export function LinkOpener() {
  const token = useRef<string | null>(null);
  const started = useRef(false);
  const [state, setState] = useState<State>("opening");

  async function open() {
    if (!token.current) {
      setState("dead");
      return;
    }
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
        // The token never stays in the address bar or history (T4).
        window.history.replaceState(null, "", window.location.pathname);
        window.location.replace(body.next);
        return;
      }
      setState(response.status === 429 ? "throttled" : response.status >= 500 ? "failed" : "dead");
    } catch {
      setState("failed");
    }
  }

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const hash = window.location.hash.replace(/^#/, "");
    token.current = hash || null;
    void open();
  }, []);

  if (state === "dead") return <DeadLink />;
  if (state === "throttled") {
    return (
      <section className="rounded-lg border border-alabaster bg-white p-5" data-testid="throttled">
        <h2 className={reviewTitle}>Link not working</h2>
        <p className="mt-3">{THROTTLED_TEXT}</p>
      </section>
    );
  }
  if (state === "failed") {
    return (
      <section className="rounded-lg border border-alabaster bg-white p-5" data-testid="open-failed">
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
