import type { Progress, StepKey } from "@/data/core/getting-started-model";
import type { PortalModule } from "@/components/menu/modules";

/**
 * Story 19.10: every step of "Getting started", in order. A step belongs to a module and is there for whoever has that
 * module (`modulesFor`); `null` is for everyone. A new step is one entry here, its key in the model, and its page.
 */
export type Step = { key: StepKey; module: PortalModule["key"] | null; title: string; line: string; href: string };

export const STEPS: readonly Step[] = [
  { key: "phone", module: null, title: "Put the portal on your phone", line: "So it’s one tap away", href: "/getting-started/phone" },
  { key: "receipt", module: "receipts", title: "Add a receipt", line: "Practice with a made-up one", href: "/receipts/practice/receipt" },
  { key: "trip", module: "receipts", title: "Log a trip", line: "Miles you drove for ministry", href: "/receipts/practice/trip" },
  { key: "hand-in", module: "receipts", title: "Hand them in", line: "So you’re paid back", href: "/receipts/practice/hand-in" },
];

/** Story 21.10: while Finance is not in use, nothing says anyone is paid back. */
export const stepsFor = (modules: readonly { key: PortalModule["key"] }[], financeInUse = true): Step[] =>
  STEPS.filter((s) => s.module === null || modules.some((m) => m.key === s.module)).map((s) => (s.key === "hand-in" && !financeInUse ? { ...s, line: "So they’re all in one place" } : s));

/** The next one to offer: the first after `after` that is neither done nor skipped, then the first of all. */
export function nextStep(steps: Step[], progress: Progress, after?: StepKey): Step | null {
  const open = steps.filter((s) => s.key !== after && !progress[s.key]);
  const from = steps.findIndex((s) => s.key === after);
  return open.find((s) => steps.indexOf(s) > from) ?? open[0] ?? null;
}

/** What Home shows: the next step, "You're all set" once, or nothing. */
export function cardFor(steps: Step[], progress: Progress): { next: Step } | "all-set" | null {
  if (progress.card) return null;
  const next = nextStep(steps, progress);
  return next ? { next } : progress["all-set"] ? null : "all-set";
}

/** A module's offer, until it is answered or one of the module's steps was done from somewhere else. */
export const offers = (module: "receipts", progress: Progress): boolean => !progress[`offer:${module}`] && !STEPS.some((s) => s.module === module && progress[s.key]);
