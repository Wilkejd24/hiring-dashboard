import Link from "@/app/ui/link";
import { actorFromSession } from "@/src/access";
import { countWaiting, getHandInSummary, type GlanceReceipt } from "@/src/access/receipts-hand-in";
import { getHomeSpending } from "@/src/access/receipts-spending";
import { can } from "@/src/identity/permissions";
import type { StaffSession } from "@/src/identity/session";
import { countWords, many, needsWords } from "@/src/receipts/hand-in-model";
import { formatCents } from "@/src/receipts/money";
import { SpendingCard } from "./home-spending";
import { dayWords } from "./words";

/** While the reads are on their way: the height of the spending card. */
export function ReceiptsHomeSkeleton() {
  return <div aria-hidden="true" data-testid="home-receipts-loading" className="h-[292px] animate-pulse rounded-(--radius-lg) border border-border bg-surface shadow-card" />;
}

/** What the card draws. Home starts this with its other reads, so the card is ready when its turn comes. */
export function readReceiptsHome(staff: StaffSession, now: Date) {
  const actor = actorFromSession(staff);
  return Promise.all([getHandInSummary(actor, { glance: true }), can(staff, "receipts.finance") ? countWaiting(actor) : null, getHomeSpending(actor, now)]);
}

type Read = Awaited<ReturnType<typeof readReceiptsHome>>;

/** What of the reads there is to draw. */
function toDraw([summary, waiting, spending]: Read, financeInUse: boolean) {
  // Nothing this year: no card.
  const shown = spending && (spending.year.categories.length > 0 || spending.year.totalCents !== 0) ? spending : null;
  const { count = 0, owed = 0, sentBack = [], check = [], latest = [] } = summary ?? {};
  // Story 21.10: what is owed is Finance's to say.
  const handIn = Boolean(count || (owed && financeInUse) || sentBack.length || waiting || check.length || latest.length);
  return { handIn, shown };
}

/** Whether the card below draws anything: Home says nothing needs a person only when it does not (story 19.26). */
export async function receiptsHomeDraws(read: ReturnType<typeof readReceiptsHome>, financeInUse: boolean): Promise<boolean> {
  const { handIn, shown } = toDraw(await read, financeInUse);
  return handIn || shown !== null;
}

/** Story 21.12: a few receipts to open, as on the old app's Home. */
function Receipts({ title, rows, fallback, all }: { title: string; rows: GlanceReceipt[]; fallback: string; all?: boolean }) {
  if (!rows.length) return null;
  return (
    <section aria-label={title} className="overflow-hidden rounded-(--radius-lg) border border-border bg-surface shadow-card">
      <div className="flex min-h-11 items-center justify-between gap-3 px-4 pt-1">
        <h2 className="text-sm font-semibold text-text-muted">{title}</h2>
        {all ? (
          <Link href="/receipts?all=1" className="inline-flex min-h-11 items-center text-sm font-semibold text-accent">
            View all<span className="sr-only"> receipts</span>
          </Link>
        ) : null}
      </div>
      <ul className="m-0 list-none divide-y divide-divider p-0">
        {rows.map((r) => (
          <li key={r.id}>
            <Link href={`/receipts/check/${r.id}`} className="flex min-h-14 items-center gap-3 px-4 py-2 text-text no-underline hover:bg-surface-subtle hover:no-underline">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{r.vendor || fallback}</span>
                {r.date ? <span className="block text-[13px] text-text-muted">{dayWords(r.date)}</span> : null}
              </span>
              <span className="shrink-0 font-semibold tabular-nums">{r.cents === null ? "No total" : formatCents(r.cents)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Receipts on the portal's Home (stories 21.4 and 19.6): "Ready to hand in" in the Receipts color beside the person's
 * own spending, then what is waiting to be paid back, what finance sent back, and for finance the hand-ins waiting.
 * Each is drawn only when there is something.
 */
export async function ReceiptsHome({ read, now, financeInUse }: { read: ReturnType<typeof readReceiptsHome>; now: Date; financeInUse: boolean }) {
  const result = await read;
  const [summary, waiting] = result;
  const { handIn, shown } = toDraw(result, financeInUse);
  if (!handIn && !shown) return null;
  const { count = 0, cents = 0, receipts = 0, needs, owed = 0, sentBack = [], check = [], latest = [] } = summary ?? {};
  const owedLine = owed && financeInUse ? `${formatCents(owed)} handed in and waiting to be paid back to you.` : "";
  const needsLine = needs ? needsWords(needs) : "";
  const trips = count - receipts;
  // Story 21.11: without Finance, trips are handed in with their own report.
  const goTo = [
    ...(financeInUse || receipts ? [{ href: "/receipts/hand-in", label: "Hand in now" }] : []),
    ...(!financeInUse && trips ? [{ href: "/receipts/mileage?report=1", label: "Make a mileage report" }] : []),
  ];
  const beside = Boolean(handIn) && (count > 0 || check.length > 0 || latest.length > 0) && shown !== null;
  return (
    <div className={`grid gap-4 ${beside ? "min-[900px]:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]" : ""} ${check.length || latest.length ? "items-start" : ""}`}>
      {handIn ? (
        <div className="flex min-w-0 flex-col gap-3" data-testid="home-receipts">
          {count ? (
            <section aria-labelledby="ready-to-hand-in" className="flex flex-1 flex-col rounded-(--radius-lg) p-5 shadow-card" style={{ backgroundColor: "var(--mod-receipts-fill)", color: "var(--mod-receipts-on)" }}>
              <h2 id="ready-to-hand-in" className="text-sm font-semibold">
                Ready to hand in
              </h2>
              <p className="mt-1 text-4xl font-bold tabular-nums">{formatCents(cents)}</p>
              <p className="text-base">{countWords({ receipts, trips })}</p>
              {needsLine ? <p className="mt-3 rounded-(--radius) bg-warning-bg px-3 py-2 text-sm font-semibold text-warning-text">{needsLine}</p> : null}
              <div className="mt-auto flex flex-col gap-2 pt-4">
                {goTo.map(({ href, label }) => (
                <Link key={href} href={href} className="flex min-h-12 w-full items-center justify-center rounded-(--radius) bg-paper text-base font-semibold no-underline hover:bg-paper/90 hover:no-underline focus-visible:outline-paper" style={{ color: "var(--mod-receipts-deep)" }}>
                  {label}
                </Link>
                ))}
              </div>
              {owedLine ? <p className="mt-3 text-sm">{owedLine}</p> : null}
            </section>
          ) : null}
          {waiting || sentBack.length || (!count && owedLine) ? (
            <ul className="m-0 list-none divide-y divide-divider overflow-hidden rounded-(--radius-lg) border border-border bg-surface p-0 shadow-card">
              {waiting ? (
                <li>
                  <Link href="/receipts/finance" className="flex min-h-14 items-center px-4 py-3 font-semibold text-text no-underline hover:bg-surface-subtle">
                    {many(waiting, "hand-in")} waiting for finance
                  </Link>
                </li>
              ) : null}
              {sentBack.map((s) => (
                <li key={s.id}>
                  <Link href={s.kind === "receipt" ? `/receipts/check/${s.id}` : `/receipts/mileage/${s.id}`} className="block min-h-14 px-4 py-3 text-text no-underline hover:bg-surface-subtle">
                    <span className="block font-semibold">{s.kind === "receipt" ? "A receipt was sent back" : "A trip was sent back"}</span>
                    <span className="block text-sm text-text-muted">{s.note}</span>
                  </Link>
                </li>
              ))}
              {!count && owedLine ? <li className="px-4 py-3 text-sm text-text-muted">{owedLine}</li> : null}
            </ul>
          ) : null}
          <Receipts title="Needs checking" rows={check} fallback="New receipt" />
          <Receipts title="Latest receipts" rows={latest} fallback="Untitled" all />
        </div>
      ) : null}
      {shown ? <SpendingCard spending={shown} now={now} /> : null}
    </div>
  );
}
