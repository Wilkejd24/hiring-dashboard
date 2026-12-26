"use client";

import { useState } from "react";
import { Card } from "@/components/display/card";
import { formatRate, IRS_RATES_URL, type Rate } from "@/data/receipts/mileage";
import { RATE_CHECK_MONTHS } from "@/data/receipts/model";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { inputClass, primaryButton, secondaryButton } from "@/components/controls/styles";
import { useChanged, useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { label } from "./field-label";
import { confirmMileageRateAction, saveMileageRateAction, setRateCheckMonthsAction } from "./actions";
import { useSave } from "@/components/forms/use-save";

/** A church day written out, without the time zone moving it. */
const written = (day: string) => new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
const range = (r: Rate) => (r.endsOn ? `${written(r.startsOn)} to ${written(r.endsOn)}` : `From ${written(r.startsOn)}`);

export function Rates({ rates, currentId, checkedOn, months, due }: { rates: Rate[]; currentId: string | null; checkedOn: string | null; months: number; due: boolean }) {
  const [editing, setEditing] = useState<{ rate: Rate | null } | null>(null);
  const { save, pending, error } = useSave();
  const current = rates.find((r) => r.id === currentId) ?? null;
  const others = rates.filter((r) => r.id !== currentId);
  return (
    <>
      {error ? <ErrorBox>{error.message}</ErrorBox> : null}
      <Card
        title="Rate now"
        data-testid="rate-now"
        actions={
          <button type="button" className={secondaryButton} onClick={() => setEditing({ rate: null })}>
            Add a rate
          </button>
        }
      >
        {current ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="m-0 text-2xl font-semibold tabular-nums">${formatRate(current.rate)} a mile</p>
              <p className="m-0 text-sm text-text-muted">{range(current)}</p>
            </div>
            <button type="button" className={secondaryButton} onClick={() => setEditing({ rate: current })}>
              Change<span className="sr-only"> the rate now</span>
            </button>
          </div>
        ) : (
          <p className="m-0 text-sm text-text-muted">No rate covers today, so trips today have no amount.</p>
        )}
      </Card>

      {rates.length > 0 ? (
        <Card title="Is this still the IRS rate?" data-testid="rate-check">
          <div className="flex flex-col gap-3">
            <p className="m-0 text-sm text-text-muted">
              {checkedOn ? `Last checked ${written(checkedOn)}.` : "Not checked yet."} {due ? "It is due a check." : ""}{" "}
              <a href={IRS_RATES_URL} target="_blank" rel="noopener noreferrer" className="font-semibold text-accent underline underline-offset-4">
                See the IRS rates<span className="sr-only"> (opens in a new tab)</span>
              </a>
            </p>
            <div className="flex flex-wrap items-end gap-4">
              <button type="button" className={primaryButton} disabled={pending} onClick={() => save(() => confirmMileageRateAction(), "Checked today")}>
                Still correct
              </button>
              <div>
                <label htmlFor="rate-months" className={label}>
                  Ask again every
                </label>
                <select id="rate-months" className={`${inputClass} w-40`} defaultValue={months} disabled={pending} onChange={(e) => save(() => setRateCheckMonthsAction(Number(e.target.value)), "Saved")}>
                  {RATE_CHECK_MONTHS.map((m) => (
                    <option key={m} value={m}>
                      {m === 1 ? "1 month" : `${m} months`}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </Card>
      ) : null}

      {others.length > 0 ? (
        <Card title="Earlier and later rates" data-testid="rate-others">
          <ul className="m-0 list-none p-0">
            {others.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 border-t border-divider py-3 first:border-t-0">
                <div className="min-w-0">
                  <p className="m-0 font-semibold tabular-nums">${formatRate(r.rate)}</p>
                  <p className="m-0 text-sm text-text-muted">{range(r)}</p>
                </div>
                <button type="button" className={secondaryButton} onClick={() => setEditing({ rate: r })}>
                  Change<span className="sr-only"> the rate {range(r)}</span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <Dialog open={editing !== null} onClose={() => setEditing(null)} title={editing?.rate ? "Change this rate" : "Add a rate"}>
        <RateForm rate={editing?.rate ?? null} close={() => setEditing(null)} />
      </Dialog>
    </>
  );
}

function RateForm({ rate, close }: { rate: Rate | null; close: () => void }) {
  const [amount, setAmount] = useState(rate ? formatRate(rate.rate) : "");
  const [from, setFrom] = useState(rate?.startsOn ?? "");
  const [to, setTo] = useState(rate?.endsOn ?? "");
  const { save, pending, error } = useSave();
  const fields = error?.fields ?? {};
  useUnsavedGuard(useChanged({ amount, from, to }) && !pending, rate ? "Discard your changes to this rate?" : "Discard this unsaved rate?");
  const described = (key: string) => ({ "aria-invalid": fields[key] ? true : undefined, "aria-describedby": fields[key] ? `rate-${key}-error` : undefined });
  return (
    <form
      className="flex flex-col gap-3"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        save(() => saveMileageRateAction(rate?.id ?? null, { from, to, rate: amount }), "Rate saved", close);
      }}
    >
      <div>
        <label htmlFor="rate-rate" className={label}>
          Dollars a mile
        </label>
        <input id="rate-rate" inputMode="decimal" className={inputClass} value={amount} onChange={(e) => setAmount(e.target.value)} {...described("rate")} />
        <FieldError id="rate-rate-error" message={fields.rate} />
      </div>
      <div>
        <label htmlFor="rate-from" className={label}>
          Starts
        </label>
        <input id="rate-from" type="date" className={inputClass} value={from} onChange={(e) => setFrom(e.target.value)} {...described("from")} />
        <FieldError id="rate-from-error" message={fields.from} />
      </div>
      <div>
        <label htmlFor="rate-to" className={label}>
          Ends (leave empty for no end)
        </label>
        <input id="rate-to" type="date" className={inputClass} value={to} onChange={(e) => setTo(e.target.value)} {...described("to")} />
        <FieldError id="rate-to-error" message={fields.to} />
      </div>
      {error && error.code !== "invalid_input" ? <ErrorBox>{error.message}</ErrorBox> : null}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className={secondaryButton} onClick={close}>
          Cancel
        </button>
        <button type="submit" className={primaryButton} disabled={pending}>
          {pending ? "Saving…" : "Save rate"}
        </button>
      </div>
    </form>
  );
}
