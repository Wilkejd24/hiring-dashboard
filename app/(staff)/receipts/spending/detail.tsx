import { ChevronRight } from "@/app/ui/icons";
import Link from "@/app/ui/link";
import type { PersonTotal, Spending } from "@/src/access/receipts-spending";
import { formatCents } from "@/src/receipts/money";
import { MILEAGE, type SpendingPeriod } from "@/src/receipts/spending";
import { miles, tripCount, unratedNote } from "../mileage/format";
import { chip } from "./chip";
import { spendingHref } from "./href";

const shortDate = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" });

type Open = NonNullable<Spending["open"]>;

export const accountTitle = (number: string | null, name: string) => (number && /^\d/.test(number) ? `${number} ${name}` : name);

function Switch({ period, category, view }: { period: SpendingPeriod; category: string; view: "mine" | "everyone" }) {
  return (
    <div role="group" aria-label="Whose spending" className="flex flex-wrap gap-2">
      {(["mine", "everyone"] as const).map((v) => (
        <Link key={v} href={spendingHref(period, category, v)} scroll={false} aria-current={v === view ? "page" : undefined} className={chip(v === view)}>
          {v === "mine" ? "Mine" : "Everyone"}
        </Link>
      ))}
    </div>
  );
}

function Figure({ label, cents }: { label: string; cents: number }) {
  return (
    <div>
      <p className="text-sm text-text-muted">{label}</p>
      <p data-testid="spending-figure" className="text-[32px] font-bold leading-tight tabular-nums">
        {formatCents(cents)}
      </p>
    </div>
  );
}

function Yours({ yours, total }: { yours: number; total: number }) {
  const share = total > 0 ? Math.min(100, Math.max(0, (yours / total) * 100)) : 0;
  return (
    <div className="flex flex-col gap-3">
      <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-surface-sunken">
        <div className="h-full rounded-full bg-accent" style={{ width: `${share}%` }} />
      </div>
      <p data-testid="spending-yours" className="flex justify-between gap-3 text-sm">
        <span className="text-text-muted">Yours</span>
        <span className="font-semibold tabular-nums">{formatCents(yours)}</span>
      </p>
    </div>
  );
}

function People({ people }: { people: PersonTotal[] }) {
  return (
    <div data-testid="spending-people" className="border-t border-divider pt-3">
      <h3 className="pb-1 text-sm">By person</h3>
      <ul>
        {people.map((p, i) => (
          <li key={i} className="flex justify-between gap-3 py-1.5 text-sm">
            <span className="min-w-0 truncate">{p.name}</span>
            <span className="font-semibold tabular-nums">{formatCents(p.cents)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const Note = ({ children }: { children: React.ReactNode }) => <p className="border-t border-divider pt-3 text-sm text-text-muted">{children}</p>;

/** The open line: Mine or Everyone (story 21.5). */
export function Detail({ open, period, when }: { open: Open; period: SpendingPeriod; when: string }) {
  const isMileage = open.key === MILEAGE;
  const switchable = isMileage || ("everyone" in open ? open.everyone : true);
  return (
    <div data-testid="spending-detail" id="spending-open" className="flex flex-col gap-4 border-t border-divider bg-surface-subtle px-4 py-4">
      {switchable ? <Switch period={period} category={open.key} view={open.view} /> : null}
      {"summary" in open ? (
        open.view === "mine" ? (
          <>
            <Figure label={`Your total, ${when}`} cents={open.summary.cents} />
            <p className="text-sm text-text-muted">
              {tripCount(open.summary.trips)} · {miles(open.summary.totalMilesX100)}
            </p>
            <Link href="/receipts/mileage" className="inline-flex min-h-11 items-center gap-1 self-start text-sm font-semibold text-accent">
              Your trips
              <ChevronRight size={16} />
            </Link>
          </>
        ) : (
          <>
            <Figure label={`All staff together, ${when}`} cents={open.summary.cents} />
            <Yours yours={open.yoursCents} total={open.summary.cents} />
            <People people={open.people} />
          </>
        )
      ) : open.view === "everyone" ? (
        <>
          <Figure label={`All staff together, ${when}`} cents={open.totalCents} />
          <Yours yours={open.yoursCents} total={open.totalCents} />
          {open.people ? (
            <>
              <People people={open.people} />
              <Note>Receipts not handed in yet stay private. Only their amount counts here.</Note>
            </>
          ) : (
            <Note>A total only. Names and receipts of other people are not shown.</Note>
          )}
        </>
      ) : (
        <>
          <Figure label={`Your total, ${when}`} cents={open.totalCents} />
          {open.receipts.length === 0 ? (
            <p className="text-sm text-text-muted">You have no receipts here.</p>
          ) : (
            <ul className="border-t border-divider">
              {open.receipts.map((r) => (
                <li key={r.id} className="border-b border-divider last:border-b-0">
                  <Link href={`/receipts/check/${r.id}`} data-testid="spending-receipt" className="flex min-h-14 items-center gap-3 py-2 text-text no-underline hover:bg-surface-subtle hover:no-underline">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{r.vendor || "Receipt"}</span>
                      <span className="block text-[13px] text-text-muted">
                        {shortDate.format(new Date(`${r.date}T00:00:00Z`))}
                        {r.splitOfCents === null ? "" : ` · part of ${formatCents(r.splitOfCents)}`}
                      </span>
                    </span>
                    <span className="text-sm font-semibold tabular-nums">{formatCents(r.cents)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {"summary" in open && open.summary.unrated > 0 ? <p className="text-[13px] font-semibold text-warning-text">{unratedNote(open.summary.unrated)}</p> : null}
    </div>
  );
}
