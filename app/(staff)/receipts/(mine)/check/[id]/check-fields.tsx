/** The fields of the check page's form, what each starts with and its label. */

import type { ReactNode } from "react";
import { Chip } from "@/components/display/chip";
import type { ReceiptView } from "@/data/access/receipts-add";
import { centsToInput } from "@/data/receipts/money";

export type Field = "vendor" | "date" | "total" | "tax" | "tip" | "paymentMethod" | "cardLast4" | "purpose" | "paidBy";
export type Part = { number: string; amount: string };

export const fromView = (v: ReceiptView): Record<Field, string> => ({
  vendor: v.vendor,
  date: v.date ?? "",
  total: centsToInput(v.totalCents),
  tax: centsToInput(v.taxCents),
  tip: centsToInput(v.tipCents),
  paymentMethod: v.paymentMethod ?? "",
  cardLast4: v.cardLast4 ?? "",
  purpose: v.purpose,
  paidBy: v.paidBy,
});

export function Label({ htmlFor, children, check }: { htmlFor: string; children: ReactNode; check?: boolean }) {
  return (
    <div className="mb-1 flex items-center justify-between gap-2">
      <label htmlFor={htmlFor} className="text-[13px] font-semibold text-text-muted">
        {children}
      </label>
      {check ? (
        <Chip variant="warning" data-testid={`check-${htmlFor}`}>
          Check this
        </Chip>
      ) : null}
    </div>
  );
}
