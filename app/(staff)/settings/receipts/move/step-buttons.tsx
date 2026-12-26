"use client";

// The button that goes on to the next step of the move, and Back.

import { primaryButton, secondaryButton } from "@/components/controls/styles";
import type { Progress } from "./move-types";
import { ProgressLine } from "./progress-line";

export function StepButtons({ busy, progress, back, next, disabled, onNext }: { busy: string; progress: Progress | null; back: () => void; next: string; disabled: boolean; onNext: () => void }) {
  return (
    <div className="flex flex-col gap-3">
      {busy && progress ? <ProgressLine progress={progress} /> : null}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={primaryButton} disabled={disabled || !!busy} onClick={onNext}>
          {busy || next}
        </button>
        <button type="button" className={secondaryButton} disabled={!!busy} onClick={back}>
          Back
        </button>
      </div>
    </div>
  );
}
