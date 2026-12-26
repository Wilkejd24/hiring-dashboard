import { chipClass } from "@/components/display/chip";
import type { Tone } from "@/data/communications/due";

/** A place's state chip; design states are in the module's own soft color (story 22.2). */
export function StateChip({ chip, testId }: { chip: { words: string; tone: Tone }; testId?: string }) {
  const className = chip.tone === "design" ? "inline-flex h-[22px] items-center whitespace-nowrap rounded-full bg-accent-soft px-2 text-xs font-semibold text-accent-soft-text" : chipClass(chip.tone);
  return (
    <span className={className} data-testid={testId}>
      {chip.words}
    </span>
  );
}
