/**
 * Class-string helpers for controls that must stay `<a>` or `<button>`
 * (DESIGN.md "Components"). Tokens only, no hex values.
 */

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "md" | "sm";

const BUTTON_BASE =
  "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-(--radius) font-semibold no-underline hover:no-underline disabled:cursor-not-allowed disabled:opacity-50";

// `not-disabled`, not `enabled`: a link or a summary styled as a button is never `:enabled`, and it needs the hover too.
const BUTTON_VARIANT: Record<ButtonVariant, string> = {
  primary: "border border-accent bg-accent text-on-accent not-disabled:hover:border-accent-hover not-disabled:hover:bg-accent-hover",
  secondary: "border border-border-strong bg-surface text-text not-disabled:hover:bg-surface-subtle",
  ghost: "border border-transparent bg-transparent text-text not-disabled:hover:bg-surface-sunken",
  danger: "border border-danger-solid bg-danger-solid text-white not-disabled:hover:border-danger-solid-hover not-disabled:hover:bg-danger-solid-hover",
};

// Below 760px every button is at least 44px high (DESIGN.md "Button").
const BUTTON_SIZE: Record<ButtonSize, string> = {
  md: "min-h-9 px-3.5 text-sm max-[759px]:min-h-11",
  sm: "min-h-[30px] px-2.5 text-[13px] max-[759px]:min-h-11",
};

export function button({ variant = "primary", size = "md" }: { variant?: ButtonVariant; size?: ButtonSize } = {}): string {
  return `${BUTTON_BASE} ${BUTTON_VARIANT[variant]} ${BUTTON_SIZE[size]}`;
}

/** Square icon-only button (More, pager arrows); give it an `aria-label`. */
export function iconButton({ variant = "secondary" }: { variant?: "secondary" | "ghost" } = {}): string {
  return `${BUTTON_BASE} ${BUTTON_VARIANT[variant]} size-9 max-[759px]:size-11`;
}

export const input =
  "ui-select block w-full min-h-9 rounded-(--radius) border border-border bg-surface px-3 text-sm text-text placeholder:text-text-muted hover:border-border-strong focus:border-brand disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-danger-solid max-[759px]:min-h-11 max-[759px]:text-base";
export const select = input;
export const textarea = "block w-full min-h-9 rounded-(--radius) border border-border bg-surface px-3 py-2 text-sm text-text placeholder:text-text-muted hover:border-border-strong focus:border-brand disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-danger-solid max-[759px]:text-base";

/** A text link: accent, 600, no underline at rest, underline on hover. */
export const link = "font-semibold text-accent no-underline hover:underline hover:decoration-2 hover:underline-offset-4";

export const menu = "ui-menu rounded-(--radius-lg) border border-border bg-surface p-1 shadow-pop";
export const menuItem =
  "flex min-h-9 w-full items-center gap-2 rounded-(--radius) px-3 text-left text-sm text-text no-underline hover:bg-surface-subtle hover:no-underline max-[759px]:min-h-11";

/** The looks above (DESIGN.md "Components") under the names for the ~45 files that use them. */
export const inputClass = input;
export const primaryButton = button({ variant: "primary" });
export const secondaryButton = button({ variant: "secondary" });
export const textButton =
  "rounded-(--radius) px-3 py-1.5 text-sm font-semibold text-text underline underline-offset-4 enabled:hover:decoration-2 disabled:cursor-not-allowed disabled:opacity-50";
