import { ChevronRight } from "@/components/icons/icons";
import Link from "@/components/controls/link";
import type { HomeSpending } from "@/data/access/receipts-spending";
import { churchDate } from "@/data/core/church-date";
import { formatCents } from "@/data/receipts/money";
import { periodName } from "@/data/receipts/spending";
import { swatch, type SliceColor } from "./spending/colors";
import { spendingHref } from "./spending/href";
import { shownLines, wheelSlices } from "./spending/slices";

const TOP = 3;

/**
 * The card's lines from this month's figures: the three biggest in the wheel's own colors, the rest together. The
 * amounts add up to the month's total; a line that is not above zero has no place in the bar, as on the wheel.
 */
export function glance(month: HomeSpending["month"]): { label: string; cents: number; color: SliceColor }[] {
  const slices = wheelSlices(shownLines(month, (_number, name) => name)).slice(0, TOP).filter((s) => s.color !== "other");
  const rest = month.totalCents - slices.reduce((sum, s) => sum + s.cents, 0);
  return [...slices.map(({ label, cents, color }) => ({ label, cents, color })), ...(rest === 0 ? [] : [{ label: "Everything else", cents: rest, color: "other" as const }])];
}

/** Story 19.6: the person's own spending on Home. The whole card opens Spending for this month, Mine. */
export function SpendingCard({ spending: { month, year }, now }: { spending: HomeSpending; now: Date }) {
  const none = month.categories.length === 0 && month.totalCents === 0;
  const lines = glance(month);
  const bar = lines.filter((l) => l.cents > 0);
  return (
    <section aria-labelledby="home-spending-title" data-testid="home-spending" className="relative flex min-w-0 flex-col rounded-(--radius-lg) border border-border bg-surface p-5 shadow-card hover:bg-surface-subtle">
      <div className="flex items-start justify-between gap-3">
        <h2 id="home-spending-title" className="text-sm font-semibold text-text-muted">
          Your spending in {periodName("this_month", churchDate(now))}
        </h2>
        {/* The link covers the whole card. */}
        <Link href={spendingHref("this_month")} className="flex shrink-0 items-center gap-0.5 text-sm font-semibold no-underline after:absolute after:inset-0 after:rounded-(--radius-lg) after:content-[''] hover:underline" style={{ color: "var(--mod-receipts-link)" }}>
          See all<span className="sr-only"> of your spending</span>
          <ChevronRight size={16} />
        </Link>
      </div>
      <p className="mt-1 flex flex-wrap items-baseline gap-x-3">
        {none ? <span className="text-xl font-bold">Nothing yet this month</span> : <span data-testid="home-spending-month" className="text-4xl font-bold ui-amount">{formatCents(month.totalCents)}</span>}
        <span className="text-sm text-text-muted tabular-nums" data-testid="home-spending-year">
          {formatCents(year.totalCents)} this year
        </span>
      </p>
      {bar.length > 0 ? (
        <div aria-hidden="true" className="mt-4 flex h-3.5 gap-0.5 overflow-hidden rounded-full">
          {bar.map((l) => (
            <span key={l.label} className="min-w-1" style={{ flex: `${l.cents} 1 0`, background: swatch(l.color) }} />
          ))}
        </div>
      ) : null}
      {lines.length > 0 ? (
        <ul className="m-0 mt-3 flex list-none flex-col gap-1.5 p-0">
          {lines.map((l) => (
            <li key={l.label} className="flex items-center gap-2.5" data-testid="home-spending-line">
              <span aria-hidden="true" className="size-3 shrink-0 rounded-[3px]" style={{ background: swatch(l.color) }} />
              <span className="min-w-0 flex-1 truncate">{l.label}</span>
              <span className="shrink-0 font-semibold tabular-nums">{formatCents(l.cents)}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
