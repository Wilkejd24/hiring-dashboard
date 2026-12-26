/** The classes the trip form's parts share. */

import { button } from "@/components/controls/styles";

export const big = (variant: "primary" | "secondary" | "danger") => `${button({ variant })} min-h-12 w-full text-base`;
export const pill = (on: boolean) =>
  `inline-flex min-h-11 items-center rounded-(--radius) border px-4 text-base ${on ? "border-text bg-text font-semibold text-surface" : "border-border-strong bg-surface text-text hover:bg-surface-subtle"}`;
export const fieldError = "text-[13px] font-semibold text-danger-text";
