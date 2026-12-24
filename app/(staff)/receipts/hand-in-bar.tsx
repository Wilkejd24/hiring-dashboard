import Link from "@/app/ui/link";
import { button } from "@/app/ui/styles";
import { actorFromSession } from "@/src/access";
import { getHandInSummary } from "@/src/access/receipts-hand-in";
import { requireStaffSession } from "@/src/identity/session";
import { needsWords } from "@/src/receipts/hand-in-model";
import { formatCents } from "@/src/receipts/money";
import { financeInUse } from "../receipts-open";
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
