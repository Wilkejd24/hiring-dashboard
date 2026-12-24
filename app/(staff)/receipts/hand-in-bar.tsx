import Link from "@/app/ui/link";
import { button } from "@/app/ui/styles";
import { actorFromSession } from "@/src/access";
import { getHandInSummary } from "@/src/access/receipts-hand-in";
import { requireStaffSession } from "@/src/identity/session";
import { needsWords } from "@/src/receipts/hand-in-model";
import { formatCents } from "@/src/receipts/money";

/**
 * The old app's dark bar (story 21.4), at the bottom of My receipts and of Mileage whenever something is to hand in.
 * On a phone it sits above the tab bar, clear of the + in its middle; on a wide screen at the bottom of the column.
 */
export async function HandInBar() {
  const summary = await getHandInSummary(actorFromSession(await requireStaffSession()));
  if (!summary || summary.count === 0) return null;
  const needs = needsWords(summary.needs);
  return (
    <>
      {/* Room for the list to scroll clear of the bar. */}
      <div aria-hidden="true" className="h-28 min-[760px]:hidden" />
      <div data-hand-in-bar className="z-10 max-[759px]:fixed max-[759px]:inset-x-3 max-[759px]:bottom-[calc(var(--tabbar-h)+1.25rem)] min-[760px]:sticky min-[760px]:bottom-4">
        <section aria-label="To hand in" className="flex items-center gap-3 rounded-(--radius-lg) bg-inverse py-3 pl-4 pr-3 text-(--inverse-surface) shadow-pop">
          <div className="min-w-0 flex-1">
            <p className="text-base font-bold tabular-nums">
              {summary.count} to hand in · {formatCents(summary.cents)}
            </p>
            {needs ? <p className="text-[13px] text-inverse-muted">{needs}</p> : null}
          </div>
          <Link href="/receipts/hand-in" className={`${button({ variant: "primary" })} min-h-12 shrink-0 px-5 text-base`}>
            Hand in
          </Link>
        </section>
      </div>
    </>
  );
}
