import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Chip } from "@/components/display/chip";
import Link from "@/components/controls/link";
import { getLeftReceipts } from "@/data/access/leaving";
import { SavedMessage } from "@/components/display/saved-message";
import { NotHandedIn } from "../../../../settings/users/[id]/leaving";
import { financeActor } from "../../load";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Not handed in" };

/**
 * Story 19.9: what one person who has left never handed in, for finance who don't keep people. Not found for anyone
 * active. The same part, reads and checks as on their page in Settings.
 */
export default async function FinanceLeftPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await financeActor();
  const { id } = await params;
  const left = await getLeftReceipts(actor, id);
  if (!left) notFound();
  return (
    <section className="mx-auto flex w-full max-w-[900px] flex-col gap-4">
      <div className="flex items-baseline justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h1 className="min-w-0 [overflow-wrap:anywhere]">{left.name}</h1>
          <Chip>No longer on staff</Chip>
        </div>
        <Link href="/receipts/finance" className="inline-flex min-h-11 items-center text-base font-semibold text-accent">
          Back
        </Link>
      </div>
      {left.receipts + left.trips ? <NotHandedIn userId={id} left={left} /> : <p className="text-base">Nothing left to do.</p>}
      <SavedMessage />
    </section>
  );
}
