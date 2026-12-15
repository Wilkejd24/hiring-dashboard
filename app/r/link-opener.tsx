"use client";

import { useEffect, useRef, useState } from "react";
import { DeadLink, reviewPrimaryButton } from "../(review)/review-ui";

type State = "opening" | "dead" | "failed";

/**
 * Reads the token from `location.hash` once, removes it with
 * `history.replaceState`, posts it to `/r/open` (same origin, JSON) and goes
 * to the returned `/review/<linkId>`. No token: the dead-link page.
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
        window.location.replace(body.next);
        return;
      }
      setState(response.status >= 500 ? "failed" : "dead");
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
  if (state === "failed") {
    return (
      <section className="rounded-lg border border-alabaster bg-white p-5" data-testid="open-failed">
        <h1 className="text-2xl sm:text-3xl">Couldn&apos;t open the link</h1>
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
