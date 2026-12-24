import { Chip } from "@/app/ui/chip";
import type { DesignStep } from "@/src/communications/design";
import { monthDay } from "@/src/communications/days";

/** Where a design is, in a few words. */
export function DesignChip({ step }: { step: DesignStep }) {
  const day = step.day ? monthDay(step.day) : null;
  if (step.state === "approved") return <Chip variant="success">Approved</Chip>;
  const words = {
    to_send: day ? (step.late ? `Send now, was ${day}` : `Send by ${day}`) : "To send",
    with_design: step.late ? `Draft late, was ${day}` : `Draft due ${day}`,
    draft_back: step.facts === "wrong" ? "To approve · Something is wrong" : "To approve",
  }[step.state];
  return <Chip variant={step.late || step.state === "draft_back" ? "warning" : "neutral"}>{words}</Chip>;
}
