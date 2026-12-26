import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ChevronRight, Wallet } from "@/components/icons/icons";
import Link from "@/components/controls/link";
import { actorFromSession } from "@/data/access";
import { readProgress } from "@/data/access/getting-started";
import { listReceiptRows, listSavedFilters } from "@/data/access/receipts-add";
import { countWaiting } from "@/data/access/receipts-hand-in";
import { can } from "@/data/identity/permissions";
import { requireStaffSession } from "@/data/identity/session";
import { many } from "@/data/receipts/hand-in-model";
import { ReceiptsOffer } from "../../getting-started/offer";
import { offers } from "@/components/getting-started/steps";
import { financeInUse } from "@/components/menu/receipts-open";
import { HandInBar } from "../hand-in-bar";
import { receiptPages } from "../menu";
import { ListHeader } from "./list-header";
import { ReceiptList } from "./receipt-list";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "My receipts" };

/** The receipt module's first page (story 21.2), laid out as the old app's Expenses. Closed to this person, it is a page that does not exist. */
export default async function ReceiptsPage({ searchParams }: { searchParams?: Promise<{ all?: string }> } = {}) {
  const staff = await requireStaffSession();
  if (!can(staff, "receipts.use")) notFound();
  const actor = actorFromSession(staff);
  const [rows, waiting, progress, saved] = await Promise.all([listReceiptRows(actor), can(staff, "receipts.finance") ? countWaiting(actor) : null, readProgress(actor), listSavedFilters(actor)]);
  const all = (await searchParams)?.all === "1";
  if (!rows) notFound();
  const mileage = receiptPages.find((p) => p.key === "mileage");
  return (
    <section className="mx-auto flex w-full max-w-[680px] flex-col gap-4">
      {offers("receipts", progress) ? <ReceiptsOffer /> : null}
      <ListHeader userId={staff.userId} trip={mileage ? "/receipts/mileage/new" : undefined} />
      {/* Story 19.6: on a phone Finance is not in the bottom bar; the laptop menu keeps it. */}
      {waiting === null ? null : (
        <Link href="/receipts/finance" data-testid="finance-link" className="flex min-h-14 items-center gap-3 rounded-(--radius-lg) border border-border bg-surface px-4 py-3 text-text shadow-card no-underline hover:bg-surface-subtle hover:no-underline min-[760px]:hidden">
          <span className="shrink-0 text-accent">
            <Wallet size={20} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">Finance</span>
            <span className="block text-sm text-text-muted">{waiting ? `${many(waiting, "hand-in")} waiting` : "Nothing waiting"}</span>
          </span>
          <ChevronRight size={16} className="shrink-0 text-text-muted" />
        </Link>
      )}
      <ReceiptList key={all ? "all" : "mine"} rows={rows} userId={staff.userId} financeInUse={await financeInUse()} saved={saved} start={all ? "any" : undefined} />
      <HandInBar />
    </section>
  );
}
