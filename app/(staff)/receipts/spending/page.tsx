import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { EmptyState } from "@/app/ui/empty-state";
import { ChartPie, ChevronRight } from "@/app/ui/icons";
import Link from "@/app/ui/link";
import { actorFromSession } from "@/src/access";
import { getSpending } from "@/src/access/receipts-spending";
import { churchDate } from "@/src/core/church-date";
import { receiptsOpenFor } from "@/src/identity/permissions";
import { requireStaffSession } from "@/src/identity/session";
import { formatCents } from "@/src/receipts/money";
import { MILEAGE, periodLabels, periodName, periodRange, spendingPeriods, toPeriod } from "@/src/receipts/spending";
import { receiptsOpenTo } from "../../receipts-open";
import { tripCount } from "../mileage/format";
import { chip } from "./chip";
import { swatch } from "./colors";
import { accountTitle, Detail } from "./detail";
import { spendingHref } from "./href";
import { percent, wheelSlices } from "./slices";
import { Wheel } from "./wheel";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Spending" };

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : null);

const CARD = "overflow-hidden rounded-(--radius-lg) border border-border bg-surface shadow-card";
const receiptCount = (n: number) => `${n} ${n === 1 ? "receipt" : "receipts"}`;
const rangeDay = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });
const written = (day: string) => rangeDay.format(new Date(`${day}T00:00:00Z`));

type Line = { key: string; name: string; under: string; cents: number; href: string; expands: boolean };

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
            <span className="shrink-0 font-semibold tabular-nums">{formatCents(line.cents)}</span>
          </span>
        </span>
        <ChevronRight size={16} className={`mt-1 shrink-0 text-text-muted transition-transform ${open ? "rotate-90" : ""}`} />
      </Link>
      {children}
    </li>
  );
}

/** Story 21.5: spending by account, laid out as the old receipt app's Spending screen. */
export default async function SpendingPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const staff = await requireStaffSession();
  if (!receiptsOpenFor(await receiptsOpenTo(), staff)) notFound();
  const params = await searchParams;
  const period = toPeriod(one(params.period));
  const category = one(params.category);
  const view = one(params.view) === "everyone" ? "everyone" : one(params.view) === "mine" ? "mine" : null;
  const now = new Date();
  const data = (await getSpending(actorFromSession(staff), { period, category, view: view ?? undefined }, now)) ?? notFound();
  // Someone else's category, one that does not exist, and one with nothing in this period all answer alike.
  if (category && !data.open) redirect(spendingHref(period));

  const today = churchDate(now);
  const when = periodName(period, today);
  const range = periodRange(period, today);
  const open = data.open;
  const isOpen = (key: string) => open?.key === key;
  // A second tap on the open line closes it.
  const toggle = (key: string) => spendingHref(period, isOpen(key) ? null : key);

  const mine = [
    ...data.categories.map((c) => ({ key: c.key, label: accountTitle(c.number, c.name), cents: c.mineCents })),
    ...(data.mileage ? [{ key: MILEAGE, label: "Mileage", cents: data.mileage.cents }] : []),
  ];
  const slices = wheelSlices(mine);
  const positive = slices.reduce((sum, s) => sum + s.cents, 0);
  const colorOf = (key: string) => swatch(slices.find((s) => s.key === key)?.color ?? "other");
  const shareOf = (cents: number) => (cents > 0 ? ` · ${percent(cents / positive)}` : "");

  const lines: Line[] = data.categories.map((c) => ({
    key: c.key,
    name: c.name,
    under: `${c.number === null ? "" : `${c.number} · `}${receiptCount(c.receipts)}${shareOf(c.mineCents)}`,
    cents: c.mineCents,
    href: toggle(c.key),
    expands: true,
  }));
  if (data.mileage) {
    lines.push({
      key: MILEAGE,
      name: "Mileage",
      under: `${tripCount(data.mileage.trips)}${shareOf(data.mileage.cents)}`,
      cents: data.mileage.cents,
      // Without finance access there is nothing to open: the line goes to the person's trips.
      href: data.finance ? toggle(MILEAGE) : "/receipts/mileage",
      expands: data.finance,
    });
  }
  const openMine = open ? (mine.find((l) => l.key === open.key) ?? null) : null;
  const receipts = data.categories.reduce((sum, c) => sum + c.receipts, 0);
  const detail = (key: string) => (open && isOpen(key) ? <Detail open={open} period={period} when={when} /> : null);

  return (
    <section className="mx-auto flex w-full max-w-[680px] flex-col gap-4">
      <h1>Spending</h1>
      <nav aria-label="Time frame" className="flex flex-wrap gap-2">
        {spendingPeriods.map((p) => (
          <Link key={p} href={spendingHref(p)} aria-current={p === period ? "page" : undefined} className={chip(p === period)}>
            {periodLabels[p]}
          </Link>
        ))}
      </nav>
      <p className="text-sm text-text-muted">
        {written(range.from)} – {written(range.to)}
      </p>
      {lines.length === 0 && data.others.length === 0 ? (
        <div className={CARD}>
          <EmptyState icon={<ChartPie size={24} />} title="Nothing in this time frame" hint="Try a different time frame above." />
        </div>
      ) : null}
      {lines.length > 0 ? (
        <>
          <section aria-label="Spending by account line" className={`${CARD} flex flex-col items-center p-4`}>
            <Wheel
              slices={slices}
              open={openMine}
              total={data.totalCents}
              under={receiptCount(receipts)}
              hrefs={Object.fromEntries(lines.map((l) => [l.key, l.href]))}
            />
          </section>
          <section aria-label="Account lines" className="flex flex-col gap-2">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <h2 className="text-lg">By account line</h2>
              <span className="text-sm text-text-muted">Tap a line to see more</span>
            </div>
            <ul aria-label="Your spending" className={CARD}>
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
      ) : null}
      {data.others.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg">Others’ categories, all staff</h2>
          <ul aria-label="Others’ categories" className={CARD}>
            {data.others.map((c) => (
              <LineRow key={c.key} line={{ key: c.key, name: c.name, under: `${c.number} · none of yours`, cents: c.everyoneCents, href: toggle(c.key), expands: true }} color={null} open={isOpen(c.key)}>
                {detail(c.key)}
              </LineRow>
            ))}
          </ul>
        </section>
      ) : null}
    </section>
  );
}
