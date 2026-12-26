import { TriangleAlert } from "@/components/icons/icons";
import type { ChipVariant } from "./chip";

const TONE: Record<ChipVariant | "needs-you", string> = {
  "needs-you": "border-callout-border bg-callout-bg",
  info: "border-info-text/20 bg-info-bg",
  warning: "border-warning-text/20 bg-warning-bg",
  accent: "border-callout-border bg-callout-bg",
  danger: "border-danger-text/20 bg-danger-bg",
  success: "border-success-text/20 bg-success-bg",
  neutral: "border-border bg-surface-subtle",
};

/** A soft status panel: a 600 title, then a chip, one sentence and an optional action (DESIGN.md "Callout"). */
export function Callout({
  tone = "needs-you",
  title,
  chip,
  action,
  children,
  role,
}: {
  tone?: ChipVariant | "needs-you";
  title: React.ReactNode;
  chip?: React.ReactNode;
  action?: React.ReactNode;
  children?: React.ReactNode;
  role?: "alert" | "status";
}) {
  return (
    <div role={role} className={`rounded-(--radius-lg) border px-4 py-3 ${TONE[tone]}`}>
      <p className="flex items-center gap-2 font-semibold text-text">
        {tone === "needs-you" ? <TriangleAlert size={16} className="shrink-0 text-brand" /> : null}
        {title}
      </p>
      {chip || children || action ? (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-text">
          {chip}
          {children ? <span className="min-w-0 flex-1 max-[759px]:basis-full">{children}</span> : null}
          {action ? <span className="ml-auto">{action}</span> : null}
        </div>
      ) : null}
    </div>
  );
}
