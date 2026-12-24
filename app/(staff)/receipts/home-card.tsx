import type { CSSProperties } from "react";
import Link from "@/app/ui/link";
import { button } from "@/app/ui/styles";
import { actorFromSession } from "@/src/access";
import { countWaiting, getHandInSummary } from "@/src/access/receipts-hand-in";
import { can } from "@/src/identity/permissions";
import type { StaffSession } from "@/src/identity/session";
import { countWords, many, needsWords } from "@/src/receipts/hand-in-model";
import { formatCents } from "@/src/receipts/money";
import { SECTION_COLORS } from "../module-colors";

// The old app's card: espresso with light terracotta small text, whatever a module's own colour is.
const quiet = "text-[#DEB7A0]";
// Home is charcoal (story 19.5), so the card sets the Receipts colour for its own button.
const { accent, hover } = SECTION_COLORS.receipts;
const receiptsAccent = { "--accent": accent, "--accent-hover": hover } as CSSProperties;

/**
 * Receipts on the portal's Home (story 21.4): the old app's dark "Ready to hand in" card, what is waiting to be paid
 * back, what finance sent back, and for finance the hand-ins waiting. Drawn only when there is something.
 */
export async function ReceiptsHomeCard({ staff }: { staff: StaffSession }) {
  const actor = actorFromSession(staff);
  const [summary, waiting] = await Promise.all([getHandInSummary(actor), can(staff, "receipts.finance") ? countWaiting(actor) : null]);
  if (!summary) return null;
  const { count, cents, needs, owed, sentBack } = summary;
  if (!count && !owed && !sentBack.length && !waiting) return null;
  const needsLine = needsWords(needs);
  const owedLine = owed ? `${formatCents(owed)} handed in and waiting to be paid back to you.` : "";
  return (
    <div className="flex w-full max-w-[680px] flex-col gap-3" data-testid="home-receipts">
      {count ? (
        <section aria-labelledby="ready-to-hand-in" style={receiptsAccent} className="rounded-(--radius-lg) bg-espresso p-5 text-surface shadow-card">
          <h2 id="ready-to-hand-in" className={`text-sm font-semibold ${quiet}`}>
            Ready to hand in
          </h2>
          <p className="mt-1 text-4xl font-bold tabular-nums">{formatCents(cents)}</p>
          <p className={`text-base ${quiet}`}>{countWords({ receipts: summary.receipts, trips: count - summary.receipts })}</p>
          {needsLine ? <p className="mt-3 rounded-(--radius) bg-warning-bg px-3 py-2 text-sm font-semibold text-warning-text">{needsLine}</p> : null}
          <Link href="/receipts/hand-in" className={`${button({ variant: "primary" })} mt-3 min-h-12 w-full text-base`}>
            Hand in now
          </Link>
          {owedLine ? <p className={`mt-3 text-sm ${quiet}`}>{owedLine}</p> : null}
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
          {!count && owedLine ? (
            <li className="px-4 py-3 text-sm text-text-muted">{owedLine}</li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}
