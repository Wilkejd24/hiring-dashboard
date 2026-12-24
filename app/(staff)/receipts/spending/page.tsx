import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { EmptyState } from "@/app/ui/empty-state";
import { ChartPie, ChevronRight } from "@/app/ui/icons";
import Link from "@/app/ui/link";
import { SegmentedControl } from "@/app/ui/segmented-control";
import { actorFromSession } from "@/src/access";
import { getSpending } from "@/src/access/receipts-spending";
import { churchDate } from "@/src/core/church-date";
import { receiptsOpenFor } from "@/src/identity/permissions";
import { requireStaffSession } from "@/src/identity/session";
import { formatCents } from "@/src/receipts/money";
import { MILEAGE, NO_ACCOUNT, periodLabels, periodName, periodRange, spendingPeriods, toDay, toPeriod } from "@/src/receipts/spending";
import { button, input } from "@/app/ui/styles";
import { receiptsOpenTo } from "../../receipts-open";
import { tripCount } from "../mileage/format";
import { chip } from "./chip";
import { swatch } from "./colors";
import { accountTitle, Detail } from "./detail";
import { spendingHref } from "./href";
import { percent, shownLines, wheelSlices } from "./slices";
import { Wheel } from "./wheel";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Spending" };

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : null);

const CARD = "overflow-hidden rounded-(--radius-lg) border border-border bg-surface shadow-card";
const receiptCount = (n: number) => `${n} ${n === 1 ? "receipt" : "receipts"}`;
const rangeDay = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });
const asDate = (day: string) => new Date(`${day}T00:00:00Z`);

/** `yoursCents` is the person's part, shown under Everyone. */
type Line = { key: string; name: string; under: string; cents: number; yoursCents: number | null; href: string; expands: boolean };

/** One account line, as in the old app: its colour, name, figures and, when open, what is behind it. */
function LineRow({ line, color, open, children }: { line: Line; color: string | null; open: boolean; children?: React.ReactNode }) {
  return (
    <li className="border-t border-divider first:border-t-0">
      <Link
        href={line.href}
        scroll={!line.expands}
        aria-expanded={line.expands ? open : undefined}
        data-testid="spending-row"
        className="flex w-full items-start gap-3 px-4 py-3 text-text no-underline hover:bg-surface-subtle hover:no-underline"
      >
        <span aria-hidden="true" className="mt-1.5 h-3.5 w-3.5 shrink-0 rounded-sm" style={{ background: color ?? swatch("other") }} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-base font-semibold">{line.name}</span>
          <span className="flex items-baseline justify-between gap-3">
            <span className="text-[13px] text-text-muted">{line.under}</span>
            <span className="flex shrink-0 flex-col items-end">
              <span data-testid="spending-amount" className="font-semibold tabular-nums">
                {formatCents(line.cents)}
              </span>
              {line.yoursCents === null ? null : <span className="text-[13px] text-text-muted tabular-nums">yours {formatCents(line.yoursCents)}</span>}
            </span>
          </span>
        </span>
        <ChevronRight size={16} className={`mt-1 shrink-0 text-text-muted transition-transform ${open ? "rotate-90" : ""}`} />
      </Link>
      {children}
    </li>
  );
}

/** Stories 21.5 and 21.8: spending by account, Mine or Everyone, laid out as the old receipt app's Spending screen. */
export default async function SpendingPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const staff = await requireStaffSession();
  if (!receiptsOpenFor(await receiptsOpenTo(), staff)) notFound();
  const params = await searchParams;
  const period = toPeriod(one(params.period));
  const category = one(params.category);
  const dates = { from: toDay(one(params.from)), to: toDay(one(params.to)) };
  // Anything but these two words is no choice at all.
  const asked = one(params.view) === "everyone" ? "everyone" : one(params.view) === "mine" ? "mine" : undefined;
  const now = new Date();
  const data = (await getSpending(actorFromSession(staff), { period, dates, category, view: asked }, now)) ?? notFound();
  const { view } = data;
  const all = view === "everyone";
  // Someone else's category, one that does not exist, and one with nothing in this view all answer alike.
  if (category && !data.open) redirect(spendingHref(period, null, view, dates));

  const today = churchDate(now);
  const when = periodName(period, today);
  const range = periodRange(period, today, dates);
  const dayWordsOf = (day: string) => rangeDay.format(asDate(day));
  const rangeWords =
    period === "all"
      ? "All time"
      : period !== "custom" || (dates.from && dates.to)
        ? rangeDay.formatRange(asDate(range.from), asDate(range.to))
        : dates.from
          ? `From ${dayWordsOf(dates.from)}`
          : dates.to
            ? `Up to ${dayWordsOf(dates.to)}`
            : "All time";
  const open = data.open;
  const isOpen = (key: string) => open?.key === key;
  // A second tap on the open line closes it.
  const toggle = (key: string) => spendingHref(period, isOpen(key) ? null : key, view, dates);

  const wheel = shownLines(data, accountTitle);
  const slices = wheelSlices(wheel);
  const positive = slices.reduce((sum, s) => sum + s.cents, 0);
  const colorOf = (key: string) => swatch(slices.find((s) => s.key === key)?.color ?? "other");
  const under = (words: string | null, cents: number) => [words, cents > 0 ? percent(cents / positive) : null].filter(Boolean).join(" · ");

  const lines: Line[] = data.categories.map((c) => ({
    key: c.key,
    name: c.name,
    // Under Everyone, no count: how many receipts others have is not said.
    under: under(all ? c.number : `${c.number === null ? "" : `${c.number} · `}${receiptCount(c.receipts)}`, c.cents),
    cents: c.cents,
    yoursCents: all ? c.mineCents : null,
    href: toggle(c.key),
    expands: true,
  }));
  if (data.mileage) {
    lines.push({
      key: MILEAGE,
      name: "Mileage",
      under: under(tripCount(data.mileage.trips), data.mileage.cents),
      cents: data.mileage.cents,
      yoursCents: all ? data.mileage.yoursCents : null,
      // Without finance access there is nothing to open: the line goes to the person's trips.
      href: data.finance ? toggle(MILEAGE) : "/receipts/mileage",
      expands: data.finance,
    });
  }
  // By the amounts shown; "No account yet" stays last.
  lines.sort((a, b) => Number(a.key === NO_ACCOUNT) - Number(b.key === NO_ACCOUNT) || b.cents - a.cents);
  const openLine = open ? (wheel.find((l) => l.key === open.key) ?? null) : null;
  const receipts = data.categories.reduce((sum, c) => sum + c.receipts, 0);
  const detail = (key: string) => (open && isOpen(key) ? <Detail open={open} when={when} /> : null);
  const explained = data.finance ? "All staff. Receipts with no account yet are left out." : "All staff, in the categories you’ve spent in.";

  return (
    <section className="mx-auto flex w-full max-w-[680px] flex-col gap-4">
      <h1>Spending</h1>
      <nav aria-label="Time frame" className="flex flex-wrap gap-2">
        {spendingPeriods.map((p) => (
          <Link key={p} href={spendingHref(p, null, view, dates)} aria-current={p === period ? "page" : undefined} className={chip(p === period)}>
            {periodLabels[p]}
          </Link>
        ))}
      </nav>
      {period === "custom" ? (
        <form action="/receipts/spending" className="flex flex-wrap items-end gap-3" data-testid="spending-dates">
          <input type="hidden" name="period" value="custom" />
          {all ? <input type="hidden" name="view" value="everyone" /> : null}
          {(["from", "to"] as const).map((end) => (
            <label key={end} className="flex min-w-0 flex-1 basis-32 flex-col gap-1.5 text-sm font-semibold">
              {end === "from" ? "From" : "To"}
              <input key={dates[end]} type="date" name={end} defaultValue={dates[end]} className={`${input} min-h-12`} />
            </label>
          ))}
          <button type="submit" className={`${button({ variant: "secondary" })} min-h-12`}>
            Show spending
          </button>
        </form>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-2">
        <p className="text-sm text-text-muted">{rangeWords}</p>
        <SegmentedControl
          label="Whose spending"
          selected={view}
          segments={[
            // The open line stays open, if the other view has it.
            { key: "mine", label: "Mine", href: spendingHref(period, open?.key, "mine", dates) },
            { key: "everyone", label: "Everyone", href: spendingHref(period, open?.key, "everyone", dates) },
          ]}
        />
      </div>
      {all ? (
        <p data-testid="spending-explained" className="text-sm text-text-muted">
          {explained}
        </p>
      ) : null}
      {lines.length === 0 ? (
        <div className={CARD}>
          {/* Everyone without finance access can be empty while Mine is not: mileage and receipts with no account are only there. */}
          {all && !data.finance ? (
            <EmptyState icon={<ChartPie size={24} />} title="No categories of yours in this time frame" hint="Try Mine, or a different time frame." />
          ) : (
            <EmptyState icon={<ChartPie size={24} />} title="Nothing in this time frame" hint="Try a different time frame above." />
          )}
        </div>
      ) : (
        <>
          <section aria-label="Spending by account line" className={`${CARD} flex flex-col items-center p-4`}>
            <Wheel
              slices={slices}
              open={openLine}
              total={data.totalCents}
              under={all ? "All staff" : receiptCount(receipts)}
              hrefs={Object.fromEntries(lines.map((l) => [l.key, l.href]))}
            />
          </section>
          <section aria-label="Account lines" className="flex flex-col gap-2">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <h2 className="text-lg">By account line</h2>
              <span className="text-sm text-text-muted">Tap a line to see more</span>
            </div>
            <ul aria-label={all ? "All staff’s spending" : "Your spending"} className={CARD}>
              {lines.map((l) => (
                <LineRow key={l.key} line={l} color={colorOf(l.key)} open={isOpen(l.key)}>
                  {detail(l.key)}
                </LineRow>
              ))}
            </ul>
            <p data-testid="spending-sum" className="flex justify-between gap-3 px-1 text-sm font-semibold">
              <span>Total</span>
              <span className="tabular-nums">{formatCents(data.totalCents)}</span>
            </p>
          </section>
        </>
      )}
    </section>
  );
}
