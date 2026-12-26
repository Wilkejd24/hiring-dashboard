import { Check } from "@/components/icons/icons";

/**
 * Candidate stage stepper, read-only (DESIGN.md "Stepper"). `current` is the index
 * of the current stage; earlier ones are done. On phones only the current label shows.
 */
export function Stepper({ stages, current, label = "Stage progress", currentName, currentTestId }: { stages: string[]; current: number; label?: string; currentName?: React.ReactNode; currentTestId?: string }) {
  return (
    <ol aria-label={label} className="relative flex items-center overflow-x-auto">
      {stages.map((name, i) => {
        const done = i < current;
        const isCurrent = i === current;
        return (
          <li key={`${i}-${name}`} aria-current={isCurrent ? "step" : undefined} className="flex items-center max-[759px]:flex-1 max-[759px]:first:flex-none">
            {i > 0 ? <span aria-hidden="true" className={`h-0.5 w-6 shrink-0 max-[759px]:w-auto max-[759px]:min-w-1 max-[759px]:flex-1 max-[759px]:shrink min-[760px]:w-10 ${i <= current ? "bg-accent" : "bg-divider"}`} /> : null}
            <span className="flex items-center gap-2">
              {done ? (
                <span aria-hidden="true" className="inline-flex size-5 items-center justify-center rounded-full bg-accent text-on-accent">
                  <Check size={12} strokeWidth={3} />
                </span>
              ) : isCurrent ? (
                <span aria-hidden="true" className="size-5 rounded-full border-[5px] border-accent bg-surface" />
              ) : (
                <span aria-hidden="true" className="size-5 rounded-full border-[1.5px] border-border-strong bg-surface" />
              )}
              <span
                className={`text-[13px] max-[759px]:whitespace-nowrap ${isCurrent ? "font-semibold text-text" : done ? "font-semibold text-text max-[759px]:sr-only" : "font-semibold text-text-muted max-[759px]:sr-only"}`}
              >
                {isCurrent ? <span data-testid={currentTestId}>{currentName ?? name}</span> : name}
                {done ? <span className="sr-only"> (done)</span> : isCurrent ? <span className="sr-only"> (current)</span> : <span className="sr-only"> (upcoming)</span>}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
