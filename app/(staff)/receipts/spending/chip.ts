/** The old app's chips: dark when chosen. */
export const chip = (on: boolean) =>
  `inline-flex min-h-11 shrink-0 items-center rounded-(--radius) border px-3.5 text-sm no-underline transition-none hover:no-underline ${
    on ? "border-text bg-text font-semibold text-surface hover:text-surface" : "border-border bg-surface text-text hover:bg-surface-sunken"
  }`;
