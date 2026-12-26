/** A saved receipt's row in My receipts, swiped or tapped for more. */

import { Chip } from "@/components/display/chip";
import Link from "@/components/controls/link";
import type { ReceiptListRow } from "@/data/access/receipts-add";
import { SwipeRow } from "../swipe-row";
import { amount, stateWords, subOf, titleOf } from "./row-words";

export function ReceiptRow({ row, financeInUse, onMore, onPaidBy, onDelete }: { row: ReceiptListRow; financeInUse: boolean; onMore: () => void; onPaidBy: () => void; onDelete: () => void }) {
  const open = row.state === "to_hand_in";
  // Story 21.12: handed in or not, as in the old app; Finance locks it.
  const mine = open || !financeInUse;
  return (
    <li data-testid="receipt-row">
      <SwipeRow
        right={
          mine
            ? [
                { label: row.paidBy === "own" ? "Church card" : "My own money", tone: "soft", onAct: onPaidBy },
                { label: "Delete", tone: "danger", onAct: onDelete },
              ]
            : []
        }
      >
        <div className="flex min-h-16 items-center gap-2 pr-3 hover:bg-surface-subtle">
          <Link href={`/receipts/check/${row.id}`} className="flex min-w-0 flex-1 flex-col justify-center self-stretch py-3 pl-4 text-text no-underline hover:no-underline">
            <span className="flex min-w-0 items-center gap-1.5">
              <span className="truncate text-base font-semibold">{titleOf(row)}</span>
              {row.paidBy === "own" ? <span className="shrink-0 rounded-(--radius) bg-accent-soft px-1.5 py-0.5 text-xs font-semibold text-accent-soft-text">Pay me back</span> : null}
            </span>
            <span className="block truncate text-[13px] text-text-muted">{subOf(row)}</span>
            {row.sentBackNote ? <span className="block text-[13px] font-semibold text-warning-text">Sent back: {row.sentBackNote}</span> : null}
            {row.accounts.length === 0 ? (
              <span className="mt-1">
                <Chip variant="warning">Needs account</Chip>
              </span>
            ) : null}
          </Link>
          <div className="flex shrink-0 flex-col items-end py-1">
            <span className="text-base font-semibold tabular-nums">{amount(row.totalCents)}</span>
            <button type="button" aria-haspopup="dialog" aria-label={`${stateWords(row, financeInUse)}. More for ${titleOf(row)}`} onClick={onMore} className="inline-flex min-h-11 items-center">
              <Chip variant={open ? "neutral" : "success"}>{stateWords(row, financeInUse)} ▾</Chip>
            </button>
          </div>
        </div>
      </SwipeRow>
    </li>
  );
}
