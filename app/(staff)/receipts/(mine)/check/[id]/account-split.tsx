/** Which account a receipt is filed under, or how its total is split over several. */

import { FieldError } from "@/components/forms/form-messages";
import { inputClass, textButton } from "@/components/controls/styles";
import { SPLIT_MAX } from "@/data/receipts/model";
import { formatCents } from "@/data/receipts/money";
import type { suggestAccounts } from "@/data/receipts/suggest";
import type { ReceiptView } from "@/data/access/receipts-add";
import { yearOfDate } from "@/data/receipts/chart-year";
import { AccountPicker } from "../../../account-picker";
import type { Part } from "./check-fields";

const chipClass = (on: boolean) =>
  `inline-flex min-h-11 items-center rounded-(--radius) border px-3 text-left text-sm ${on ? "border-text bg-text font-semibold text-surface" : "border-border-strong bg-surface text-text hover:bg-surface-subtle"}`;

export function AccountSplit({ locked, parts, chart, chips, reason, suggestions, year, date, total, left, missing, error, changeParts, setPart }: {
  locked: boolean;
  parts: Part[];
  /** The accounts of the year the receipt's date falls in. */
  chart: ReceiptView["accounts"];
  chips: ReceiptView["accounts"];
  reason: string | null;
  suggestions: ReturnType<typeof suggestAccounts>;
  year: number | null;
  date: string;
  total: string;
  left: number | null;
  missing: Part[];
  error: string | undefined;
  changeParts: (next: Part[]) => void;
  setPart: (i: number, change: Partial<Part>) => void;
}) {
  const split = parts.length > 1;
  return (
    <fieldset className="min-w-0" disabled={locked}>
      <legend className="mb-1 text-[13px] font-semibold text-text-muted">{split ? "Accounts" : "Account / category"}</legend>
      {reason ? <p className="mb-2 text-[13px] text-text-muted">{reason}</p> : null}
      {!split && chips.length ? (
        <div role="group" aria-label="Suggested accounts" className="mb-2 flex flex-wrap gap-2">
          {chips.map((a, i) => (
            <button key={a.id} type="button" aria-pressed={parts[0]!.number === a.number} className={chipClass(parts[0]!.number === a.number)} onClick={() => setPart(0, { number: a.number })}>
              {i === 0 ? <span className="text-xs font-normal">Best:&nbsp;</span> : null}
              {a.number} {a.name}
            </button>
          ))}
        </div>
      ) : null}
      <div className="flex flex-col gap-2">
        {parts.map((part, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2">
            <div className="min-w-0 flex-1 basis-48">
              <AccountPicker label={split ? `Account, part ${i + 1}` : "Account"} value={part.number} accounts={chart} suggestions={suggestions} onChange={(number) => setPart(i, { number })} invalid={!!error} />
            </div>
            {split ? (
              <>
                <div className="w-28 shrink-0">
                  <input aria-label={`Amount, part ${i + 1}`} inputMode="decimal" className={inputClass} value={part.amount} onChange={(e) => setPart(i, { amount: e.target.value })} />
                </div>
                <button type="button" className={`${textButton} min-h-11`} onClick={() => changeParts(parts.filter((_, at) => at !== i))}>
                  Drop this part
                </button>
              </>
            ) : null}
          </div>
        ))}
      </div>
      {missing.map((p) => (
        <p key={p.number} className="mt-1 text-[13px] font-semibold text-warning-text">
          {p.number} isn’t in the {year} chart. Please choose another account.
        </p>
      ))}
      {year !== null && date && year !== yearOfDate(date) ? <p className="mt-1 text-[13px] text-text-muted">Using the {year} chart of accounts.</p> : null}
      {split && left !== null ? (
        <p role="status" className="mt-1 text-[13px] font-semibold text-text-muted">
          {left === 0 ? "Split adds up to the total." : left > 0 ? `${formatCents(left)} left to assign` : `${formatCents(-left)} over the total`}
        </p>
      ) : null}
      <FieldError id="splits-error" message={error} />
      {!split && !parts[0]!.number && !locked ? <p className="mt-1 text-[13px] text-text-muted">No account picked. You can still save it now and pick one later.</p> : null}
      {parts.length < SPLIT_MAX && !locked ? (
        <button
          type="button"
          className={`${textButton} -ml-3 min-h-11`}
          onClick={() => changeParts(split ? [...parts, { number: "", amount: "" }] : [{ ...parts[0]!, amount: total }, { number: "", amount: "" }])}
        >
          {split ? "+ Add another part" : "Split across accounts"}
        </button>
      ) : null}
    </fieldset>
  );
}
