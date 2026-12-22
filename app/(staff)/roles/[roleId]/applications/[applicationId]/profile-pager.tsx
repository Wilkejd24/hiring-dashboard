import Link from "@/app/ui/link";
import { ChevronLeft, ChevronRight } from "@/app/ui/icons";
import { button, iconButton } from "@/app/ui/styles";

/**
 * Story 20 (E07-REQ-116, 118): "n of total" with Previous and Next, which open the neighbouring candidates of the
 * list the user came from, on the same tab. On the first or last candidate that button is off.
 */
export function ProfilePager({
  position,
  total,
  previousHref,
  nextHref,
  compact = false,
}: {
  position: number;
  total: number;
  previousHref: string | null;
  nextHref: string | null;
  /** The phone's version: two 44px arrows on the breadcrumb line. */
  compact?: boolean;
}) {
  if (compact) {
    const arrow = iconButton({ variant: "ghost" });
    const arrowOff = `${arrow} cursor-not-allowed opacity-40`;
    const step = (href: string | null, rel: "prev" | "next", label: string, icon: React.ReactNode) =>
      href ? (
        <Link href={href} className={arrow} rel={rel} aria-label={label} data-testid={`pager-${rel}-phone`}>
          {icon}
        </Link>
      ) : (
        <span role="link" aria-disabled="true" aria-label={label} className={arrowOff} data-testid={`pager-${rel}-phone`}>
          {icon}
        </span>
      );
    return (
      <nav aria-label="Candidates in this list" className="flex shrink-0 items-center" data-testid="profile-pager-phone">
        <span className="pr-1 text-[13px] font-semibold tabular-nums text-text-muted">
          {position} of {total}
        </span>
        {step(previousHref, "prev", "Previous", <ChevronLeft size={20} />)}
        {step(nextHref, "next", "Next", <ChevronRight size={20} />)}
      </nav>
    );
  }
  const on = button({ variant: "secondary", size: "sm" });
  const off = `${button({ variant: "ghost", size: "sm" })} cursor-not-allowed text-text-muted opacity-60`;
  return (
    <nav aria-label="Candidates in this list" className="flex items-center gap-2" data-testid="profile-pager">
      <span className="text-sm font-semibold tabular-nums text-text-muted" data-testid="pager-position">
        {position} of {total}
      </span>
      {previousHref ? (
        <Link href={previousHref} className={on} rel="prev" data-testid="pager-previous">
          Previous
        </Link>
      ) : (
        <span role="link" aria-disabled="true" className={off} data-testid="pager-previous">
          Previous
        </span>
      )}
      {nextHref ? (
        <Link href={nextHref} className={on} rel="next" data-testid="pager-next">
          Next
        </Link>
      ) : (
        <span role="link" aria-disabled="true" className={off} data-testid="pager-next">
          Next
        </span>
      )}
    </nav>
  );
}
