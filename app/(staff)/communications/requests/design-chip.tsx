import { Chip } from "@/components/display/chip";
import type { DesignStep } from "@/data/communications/design";
import { monthDay } from "@/data/communications/days";

/** Where a design is, in a few words. */
export function DesignChip({ step }: { step: DesignStep }) {
  const day = step.day ? monthDay(step.day) : null;
  if (step.state === "done") return <Chip variant="success">Done</Chip>;
  if (step.facts === "wrong") return <Chip variant="warning">Something is wrong</Chip>;
  const words = step.state === "to_send" ? (day ? (step.late ? `Send now, was ${day}` : `Send by ${day}`) : "To send") : step.late ? `Late, was due ${day}` : `Due ${day}`;
  return <Chip variant={step.late ? "warning" : "neutral"}>{words}</Chip>;
}
