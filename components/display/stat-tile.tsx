import Link from "@/components/controls/link";
import type { ChipVariant } from "./chip";
import { Chip } from "./chip";

/** A Needs-you tile: the number over a chip and a short label; a link to the filtered list (DESIGN.md "Stat tile"). */
export function StatTile({
  value,
  chip,
  chipVariant = "neutral",
  label,
  href,
  ...rest
}: {
  value: React.ReactNode;
  chip?: React.ReactNode;
  chipVariant?: ChipVariant;
  label: React.ReactNode;
  href?: string;
} & Omit<React.HTMLAttributes<HTMLElement>, "children">) {
  const inner = (
    <>
      <span className="block text-2xl font-bold leading-tight tabular-nums text-text max-[759px]:row-span-2 max-[759px]:min-w-7">{value}</span>
      {chip ? <Chip variant={chipVariant} className="mt-1.5 max-[759px]:mt-0 max-[759px]:justify-self-start">{chip}</Chip> : null}
      <span className="mt-1 block text-[13px] font-semibold text-text-muted max-[759px]:col-start-2 max-[759px]:mt-0.5">{label}</span>
    </>
  );
  const cls = "block rounded-(--radius-lg) border border-border bg-surface px-4 py-3.5 shadow-card no-underline hover:bg-surface-subtle hover:no-underline max-[759px]:grid max-[759px]:grid-cols-[auto_minmax(0,1fr)] max-[759px]:content-center max-[759px]:items-center max-[759px]:gap-x-2.5 max-[759px]:px-3 max-[759px]:py-2";
  return href ? (
    <Link href={href} className={cls} {...(rest as object)}>
      {inner}
    </Link>
  ) : (
    <div className={cls} {...rest}>
      {inner}
    </div>
  );
}
