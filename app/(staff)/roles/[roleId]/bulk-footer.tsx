"use client";

// The bottom row of a bulk dialog: how far it has got, Cancel and the confirming button.

import { textButton } from "@/components/controls/styles";

export function Footer({ progress, verb, onClose, children }: { progress: { at: number; of: number } | null; verb: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {progress ? (
        <p role="status" className="mr-auto text-sm tabular-nums">
          {verb} {progress.at} of {progress.of}… Keep this page open.
        </p>
      ) : null}
      <button type="button" className={textButton} disabled={progress !== null} onClick={onClose}>
        Cancel
      </button>
      {children}
    </div>
  );
}
