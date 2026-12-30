"use client";

// Move up and Move down for one step of a list in Settings → Onboarding.

import { useState, useTransition } from "react";
import { announceSaved } from "@/components/display/saved-message";
import { ErrorBox } from "@/components/forms/form-messages";
import { CONNECTION } from "@/components/forms/connection-error";
import type { ActionResult } from "@/data/core/result";

const iconButton =
  "rounded-(--radius) border border-border bg-surface px-2.5 py-1.5 text-sm font-semibold text-text enabled:hover:border-border-strong enabled:hover:bg-surface-sunken disabled:cursor-not-allowed disabled:opacity-40";

/** One place up or down. `move` is a server action bound to the step; `edges` say why a button is off. */
export function MoveButtons({
  id,
  title,
  canMoveUp,
  canMoveDown,
  move,
  said,
  edges,
}: {
  id: string;
  title: string;
  canMoveUp: boolean;
  canMoveDown: boolean;
  move: (direction: "up" | "down") => Promise<ActionResult<unknown>>;
  said: string;
  edges: { first: string; last: string };
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function press(direction: "up" | "down") {
    setError(null);
    startTransition(async () => {
      try {
        const result = await move(direction);
        if (!result.ok) return setError(result.error.message);
        announceSaved(said);
        // The row re-renders in its new place: put focus back on the same button.
        requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById(`move-${direction}-${id}`)?.focus()));
      } catch {
        setError(CONNECTION);
      }
    });
  }

  return (
    <>
      <button id={`move-up-${id}`} type="button" className={iconButton} disabled={pending || !canMoveUp} onClick={() => press("up")} aria-label={`Move ${title} up`} title={canMoveUp ? "Move up" : edges.first}>
        ↑
      </button>
      <button id={`move-down-${id}`} type="button" className={iconButton} disabled={pending || !canMoveDown} onClick={() => press("down")} aria-label={`Move ${title} down`} title={canMoveDown ? "Move down" : edges.last}>
        ↓
      </button>
      {error ? (
        <div className="basis-full">
          <ErrorBox>{error}</ErrorBox>
        </div>
      ) : null}
    </>
  );
}
