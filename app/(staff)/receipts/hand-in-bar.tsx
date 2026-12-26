import Link from "@/components/controls/link";
import { button } from "@/components/controls/styles";
import { actorFromSession } from "@/data/access";
import { getHandInSummary } from "@/data/access/receipts-hand-in";
import { requireStaffSession } from "@/data/identity/session";
import { needsWords } from "@/data/receipts/hand-in-model";
import { formatCents } from "@/data/receipts/money";
import { financeInUse } from "@/components/menu/receipts-open";
import { Bar } from "./bar";

/**
 * What is to hand in, at the bottom of My receipts and of Mileage. Without Finance only the receipts: trips have their
 * own bar on Mileage, for their report (story 21.11).
 */
export async function HandInBar() {
  const [summary, together] = await Promise.all([getHandInSummary(actorFromSession(await requireStaffSession())), financeInUse()]);
  const [count, cents] = summary ? (together ? [summary.count, summary.cents] : [summary.receipts, summary.receiptCents]) : [0, 0];
  if (!summary || count === 0) return null;
  return (
    <Bar words={`${count} to hand in · ${formatCents(cents)}`} needs={needsWords({ ...summary.needs, ...(together ? {} : { rate: 0 }) })}>
      <Link href="/receipts/hand-in" className={`${button({ variant: "primary" })} min-h-12 shrink-0 px-5 text-base`}>
        Hand in
      </Link>
    </Bar>
  );
}
