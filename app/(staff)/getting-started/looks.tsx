import { Check } from "@/components/icons/icons";

/** The one dark button of "Getting started", charcoal in every module; in dark mode it turns to cream. */
export const darkButton =
  "inline-flex min-h-11 items-center justify-center whitespace-nowrap rounded-(--radius) border border-charcoal bg-(--charcoal-ink) px-5 text-base font-semibold text-surface no-underline hover:bg-[color-mix(in_srgb,var(--charcoal-ink)_88%,var(--surface))] hover:no-underline";
export const plainButton =
  "inline-flex min-h-11 items-center justify-center whitespace-nowrap rounded-(--radius) border border-border-strong bg-surface px-5 text-base font-semibold text-text no-underline hover:bg-surface-subtle hover:no-underline";
export const quietButton = "inline-flex min-h-11 items-center justify-center rounded-(--radius) px-3 text-sm font-semibold text-text-muted no-underline hover:bg-surface-sunken hover:text-text hover:no-underline";

/** A step's number, or a tick once it is done. */
export function Mark({ n, done, now = false }: { n: number; done: boolean; now?: boolean }) {
  return done ? (
    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-success-text text-surface">
      <Check size={16} />
      <span className="sr-only">Done: </span>
    </span>
  ) : (
    <span aria-hidden="true" className={`grid size-7 shrink-0 place-items-center rounded-full border-2 text-[13px] font-semibold ${now ? "border-text text-text" : "border-border-strong text-text-muted"}`}>
      {n}
    </span>
  );
}
