/** A receipt in My receipts that still needs checking. */

import { ChevronRight, Receipt } from "@/components/icons/icons";
import Link from "@/components/controls/link";
import type { ReceiptListRow } from "@/data/access/receipts-add";
import { dayWords } from "@/components/receipts/words";
import { amount } from "./row-words";

export function DraftRow({ row }: { row: ReceiptListRow }) {
  return (
    <li data-testid="receipt-row">
      <Link href={`/receipts/check/${row.id}`} className="flex min-h-16 items-center gap-3 px-4 py-3 text-text no-underline hover:bg-surface-subtle hover:no-underline">
        {row.thumbFileId ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/receipts/files/${row.thumbFileId}?v=thumbnail`} alt="" className="size-12 shrink-0 rounded-(--radius) border border-border object-cover" />
        ) : (
          <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-(--radius) bg-surface-sunken text-text-muted">
            <Receipt size={20} />
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-base font-semibold">{row.vendor || (row.reading === "pending" ? "Being read" : "New receipt")}</span>
          <span className="block text-[13px] text-text-muted">
            {dayWords(row.date)} · {amount(row.totalCents)} · needs review
          </span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-0.5 text-sm font-semibold text-accent">
          Review
          <ChevronRight size={16} />
        </span>
      </Link>
    </li>
  );
}
