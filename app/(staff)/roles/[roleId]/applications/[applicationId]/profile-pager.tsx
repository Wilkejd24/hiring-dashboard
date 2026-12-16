import Link from "next/link";
import { button } from "@/app/ui/styles";

/**
 * Story 20 (E07-REQ-116, 118): "n of total" with Previous and Next, which open the neighbouring candidates of the
 * list the user came from, on the same tab. On the first or last candidate that button is off.
 */
export function ProfilePager({
  position,
  total,
  previousHref,
  nextHref,
}: {
  position: number;
  total: number;
  previousHref: string | null;
  nextHref: string | null;
}) {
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
