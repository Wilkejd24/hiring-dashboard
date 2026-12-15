import Link from "next/link";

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
  const button =
    "inline-flex min-h-9 items-center rounded-md border border-charcoal bg-white px-3 py-1.5 text-sm font-semibold text-charcoal no-underline hover:bg-alabaster max-[759px]:min-h-11";
  const off = "inline-flex min-h-9 cursor-not-allowed items-center rounded-md border border-alabaster px-3 py-1.5 text-sm font-semibold text-[#8b8885] max-[759px]:min-h-11";
  return (
    <nav aria-label="Candidates in this list" className="flex items-center gap-2" data-testid="profile-pager">
      <span className="text-sm font-semibold tabular-nums text-[#5e5b58]" data-testid="pager-position">
        {position} of {total}
      </span>
      {previousHref ? (
        <Link href={previousHref} className={button} rel="prev" data-testid="pager-previous">
          Previous
        </Link>
      ) : (
        <span role="link" aria-disabled="true" className={off} data-testid="pager-previous">
          Previous
        </span>
      )}
      {nextHref ? (
        <Link href={nextHref} className={button} rel="next" data-testid="pager-next">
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
