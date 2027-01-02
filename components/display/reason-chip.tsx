import { Chip, type ChipVariant } from "./chip";

/**
 * One colour per Needs-you reason, the same on Home, the role's candidate list and the candidate page. The words
 * carry the meaning; the colour is a second signal. Keyed by the chip's words (`NEEDS_YOU` in data/hiring/needs-you),
 * so a client component can use it without pulling the rules into the bundle.
 */
const VARIANT: Record<string, ChipVariant> = {
  New: "info",
  "New reply": "info",
  "No reply": "warning",
  "Time not picked": "warning",
  "Times don't work": "warning",
  "Next step waiting": "accent",
  "Confirm interview time": "accent",
  "Onboarding task due": "accent",
  "Step returned": "success",
  "Not told": "danger",
  "Message bounced": "danger",
  "Message held": "danger",
  "Message failed": "danger",
};

export const reasonVariant = (label: string): ChipVariant => VARIANT[label] ?? "accent";

export function ReasonChip({ label, ...rest }: { label: string } & Omit<React.ComponentProps<typeof Chip>, "children" | "variant">) {
  return (
    <Chip variant={reasonVariant(label)} {...rest}>
      {label}
    </Chip>
  );
}
