"use client";

// How far along the Receipts move is, in words and as a bar.

import type { Progress } from "./move-types";

export function ProgressLine({ progress }: { progress: Progress | null }) {
  return (
    <div role="status" className="flex flex-col gap-2">
      <p className="font-semibold tabular-nums">{progress?.line ?? "Working…"}</p>
      <div role="progressbar" aria-label="How far along" aria-valuemin={0} aria-valuemax={progress?.of || 1} aria-valuenow={progress?.done ?? 0} className="h-2 overflow-hidden rounded-full bg-divider">
        <div className="h-full bg-accent" style={{ width: `${progress?.of ? (100 * progress.done) / progress.of : 0}%` }} />
      </div>
    </div>
  );
}
