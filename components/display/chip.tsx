export type ChipVariant = "info" | "warning" | "accent" | "danger" | "success" | "neutral";

const VARIANT: Record<ChipVariant, string> = {
  info: "bg-info-bg text-info-text",
  warning: "bg-warning-bg text-warning-text",
  accent: "bg-accent-chip-bg text-accent-chip-text",
  danger: "bg-danger-bg text-danger-text",
  success: "bg-success-bg text-success-text",
  neutral: "bg-neutral-bg text-neutral-text",
};

/** The chip look as a class string, for a span that must carry its own test id or title. */
export function chipClass(variant: ChipVariant = "neutral"): string {
  return `inline-flex h-[22px] items-center gap-1 whitespace-nowrap rounded-full px-2 text-xs font-semibold ${VARIANT[variant]}`;
}

/** Status chip (DESIGN.md "Chip"). The words carry the meaning; the optional icon is decoration. */
export function Chip({
  variant = "neutral",
  icon,
  children,
  className = "",
  ...rest
}: {
  variant?: ChipVariant;
  /** A 12px icon from `components/icons/icons.tsx`, e.g. `<Star size={12} />`. */
  icon?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
} & Omit<React.HTMLAttributes<HTMLSpanElement>, "className" | "children">) {
  return (
    <span className={`${chipClass(variant)} ${className}`.trim()} {...rest}>
      {icon}
      {children}
    </span>
  );
}
