import type { Answers } from "@/data/communications/request";
import { input } from "@/components/controls/styles";

/** The looks and small pieces the request form and its parts share. */

export const field = "flex min-w-0 flex-col gap-1.5";
export const name = "text-sm font-semibold";
export const quiet = "text-[13px] font-normal text-text-muted";
export const tall = `${input} min-h-12 text-base`;
/** A text box that grows with what is typed, then scrolls. A browser without field-sizing keeps the box as it was. */
export const grows = "field-sizing-content supports-[field-sizing:content]:min-h-[4.125rem] supports-[field-sizing:content]:max-h-60";
export const pill = "relative inline-flex min-h-11 cursor-pointer items-center rounded-full border px-4 text-sm font-semibold has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent";
export const on = "border-accent bg-accent-soft text-accent";
export const off = "border-border-strong bg-surface text-text";
export const over = "absolute inset-0 m-0 size-full cursor-pointer appearance-none rounded-[inherit] opacity-0";

/** Story 22.16: beside a question that must be answered. Read out with the label. */
export const Required = () => <span className="text-[13px] font-semibold text-accent">Required</span>;

export type Change = (key: string, change: (was: Answers) => Partial<Answers>) => void;

export function Problem({ text }: { text?: string }) {
  return text ? (
    <span role="alert" className="text-[13px] font-semibold text-danger-text">
      {text}
    </span>
  ) : null;
}
