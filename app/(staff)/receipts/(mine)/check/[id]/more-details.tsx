/** The rest of a receipt, folded away: purpose, who paid, tax and tip, the lines read, reading again and deleting. */

import type { ReactNode } from "react";
import { Card } from "@/components/display/card";
import { SegmentedControl } from "@/components/controls/segmented-control";
import { textarea, secondaryButton, textButton } from "@/components/controls/styles";
import type { ReceiptView } from "@/data/access/receipts-add";
import { PAYMENT_MAX, PURPOSE_MAX } from "@/data/receipts/model";
import { formatCents } from "@/data/receipts/money";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import type { useSave } from "../../../../settings/receipts/use-save";
import { Label, type Field } from "./check-fields";

export function MoreDetails({ view, locked, handedIn, practising, checkMore, errors, value, set, unsure, text, again, readNote, readAgain, onDelete }: {
  view: ReceiptView;
  locked: boolean;
  handedIn: boolean;
  practising: boolean;
  /** Something in here was read without certainty. */
  checkMore: boolean;
  errors: Record<string, string>;
  value: (field: Field) => string;
  set: (field: Field, v: string) => void;
  unsure: (field: Field, key: string) => boolean;
  /** One of the form's text fields. */
  text: (field: Field, label: string, props?: React.InputHTMLAttributes<HTMLInputElement>, check?: boolean) => ReactNode;
  again: ReturnType<typeof useSave>;
  readNote: string;
  readAgain: () => void;
  onDelete: () => void;
}) {
  return (
    <Card as="div" bodyClassName="px-4 py-1">
      <details open={checkMore || !!errors.purpose || !!errors.tax || !!errors.tip || !!errors.cardLast4 || undefined}>
        <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-semibold text-accent">More details (note, paid with, items){checkMore ? ": check these" : ""}</summary>
        <div className="flex flex-col gap-3 pb-3 pt-1">
      <div>
        <Label htmlFor="purpose">Business purpose / notes</Label>
        <textarea id="purpose" rows={2} placeholder="Who was it for and why?" maxLength={PURPOSE_MAX} className={textarea} value={value("purpose")} onChange={(e) => set("purpose", e.target.value)} disabled={locked} />
        <FieldError id="purpose-error" message={errors.purpose} />
      </div>
      <div>
        <span className="mb-1 block text-[13px] font-semibold text-text-muted">Paid with</span>
        <SegmentedControl
          label="Paid with"
          selected={value("paidBy")}
          onSelect={(key) => !locked && set("paidBy", key)}
          segments={[
            { key: "church_card", label: "Church card" },
            { key: "own", label: "My own money" },
          ]}
        />
        <p className="mt-1 text-[13px] text-text-muted">“My own money” means the church pays you back.</p>
      </div>
          <div className="grid grid-cols-2 gap-3">
            {text("tax", "Tax", { inputMode: "decimal" }, unsure("tax", "tax"))}
            {text("tip", "Tip", { inputMode: "decimal" }, unsure("tip", "tip"))}
            {text("paymentMethod", "Payment", { maxLength: PAYMENT_MAX, autoComplete: "off" }, unsure("paymentMethod", "payment_method"))}
            {text("cardLast4", "Card last 4", { inputMode: "numeric", maxLength: 4, autoComplete: "off" }, unsure("cardLast4", "card_last4"))}
          </div>
          {view.lines.length ? (
            <ul className="divide-y divide-divider text-sm" aria-label="Lines read from the receipt">
              {view.lines.map((l, i) => (
                <li key={i} className="flex justify-between gap-3 py-1.5">
                  <span className="min-w-0 break-words">
                    {l.quantity !== null && l.quantity !== 1 ? `${l.quantity} × ` : ""}
                    {l.description}
                  </span>
                  <span className="tabular-nums">{formatCents(l.amountCents)}</span>
                </li>
              ))}
            </ul>
          ) : null}
          {view.canRead && !view.draft && !handedIn && !practising && view.files.length ? (
            <div className="flex flex-col items-center gap-1">
              <button type="button" className={`${secondaryButton} min-h-11`} disabled={again.pending} onClick={readAgain}>
                {again.pending ? "Reading…" : "Read again with all pages"}
              </button>
              {again.error ? <ErrorBox>{again.error.message}</ErrorBox> : null}
              {readNote ? (
                <p role="status" className="text-[13px] text-text-muted">
                  {readNote}
                </p>
              ) : null}
            </div>
          ) : null}
          {locked || practising ? null : (
            <button type="button" className={`${textButton} min-h-11 self-center`} onClick={onDelete}>
              {view.draft ? "Discard" : "Delete receipt"}
            </button>
          )}
        </div>
      </details>
    </Card>
  );
}
