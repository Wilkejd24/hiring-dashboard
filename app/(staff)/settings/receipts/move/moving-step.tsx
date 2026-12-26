"use client";

// The move's fourth step: how far along it is, or how to carry on if it stopped.

import { Card } from "@/components/display/card";
import { primaryButton, secondaryButton } from "@/components/controls/styles";
import type { Progress } from "./move-types";
import { ProgressLine } from "./progress-line";

export function MovingStep({ busy, progress, onCarryOn, back }: { busy: string; progress: Progress | null; onCarryOn: () => void; back: () => void }) {
  return (
    <Card title="Moving">
      <div className="flex max-w-[60ch] flex-col gap-3">
        {busy ? (
          <>
            <ProgressLine progress={progress} />
            <p className="text-sm text-text-muted">You can close this page. To carry on later, come back and choose the same backup file.</p>
          </>
        ) : (
          <>
            <p>The move stopped. What was already moved is safe. Carry on from where it stopped.</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={primaryButton} onClick={onCarryOn}>
                Carry on
              </button>
              <button type="button" className={secondaryButton} onClick={back}>
                Back
              </button>
            </div>
          </>
        )}
      </div>
    </Card>
  );
}
