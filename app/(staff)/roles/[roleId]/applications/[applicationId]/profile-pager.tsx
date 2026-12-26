import Link from "@/components/controls/link";
import { ChevronLeft, ChevronRight } from "@/components/icons/icons";
import { iconButton } from "@/components/controls/styles";

/**
 * Story 20 (E07-REQ-116, 118): "n of total" with Previous and Next arrows on the breadcrumb line, which open the
 * neighbouring candidates of the list the user came from, on the same tab. On the first or last one the arrow is off.
 */
export function ProfilePager({ position, total, previousHref, nextHref }: { position: number; total: number; previousHref: string | null; nextHref: string | null }) {
  const arrow = iconButton({ variant: "ghost" });
  const arrowOff = `${arrow} cursor-not-allowed opacity-40`;
  const step = (href: string | null, rel: "prev" | "next", label: "Previous" | "Next", icon: React.ReactNode) =>
    href ? (
      <Link href={href} className={arrow} rel={rel} aria-label={label} title={label} data-testid={`pager-${label.toLowerCase()}`}>
        {icon}
      </Link>
    ) : (
      <span role="link" aria-disabled="true" aria-label={label} className={arrowOff} data-testid={`pager-${label.toLowerCase()}`}>
        {icon}
      </span>
    );
  return (
    <nav aria-label="Candidates in this list" className="flex shrink-0 items-center" data-testid="profile-pager">
      <span className="pr-1 text-[13px] font-semibold tabular-nums text-text-muted" data-testid="pager-position">
        {position} of {total}
      </span>
      {step(previousHref, "prev", "Previous", <ChevronLeft size={20} />)}
      {step(nextHref, "next", "Next", <ChevronRight size={20} />)}
    </nav>
  );
}
