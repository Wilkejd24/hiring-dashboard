"use client";

// The move's third step: what the move will do, before anything is moved.

import { Card } from "@/components/display/card";
import type { Checked, Progress } from "./move-types";
import { count } from "./move-wording";
import { Problems } from "./problems";
import { StepButtons } from "./step-buttons";
import { Becomes, Totals } from "./year-totals";

type Props = { checked: Checked; financeInUse: boolean; busy: string; progress: Progress | null; back: () => void; onNext: () => void };

export function CheckStep({ checked, financeInUse, busy, progress, back, onNext }: Props) {
  return (
    <>
      <Card title="Check before moving">
        <div className="flex max-w-[60ch] flex-col gap-2">
          <p>Nothing has been moved yet. This is what will happen.</p>
          <p>
            {checked.shared.accounts || checked.shared.rates || checked.shared.church
              ? `Also added, because the portal doesn’t have them: ${[count(checked.shared.accounts, "account"), count(checked.shared.rates, "mileage rate"), ...(checked.shared.church ? ["the church’s address"] : [])].join(", ")}. What the portal already has stays as it is.`
              : "The portal already has the accounts and mileage rates."}
          </p>
          <Problems list={checked.shared.problems} />
        </div>
      </Card>
      {checked.people.map((p) => (
        <Card key={p.old.id} title={p.portal.name}>
          <div className="flex flex-col gap-3">
            <p className="text-sm text-text-muted">From {p.old.name || p.old.email} in the old app.</p>
            <p className="font-semibold">
              Adds {count(p.check.adds.receipts, "receipt")}, {count(p.check.adds.files, "file")}, {count(p.check.adds.trips, "trip")} and {count(p.check.adds.usualTrips, "usual trip")}.
            </p>
            {p.check.already.receipts || p.check.already.trips ? (
              <p>
                Already in the portal and left as they are: {count(p.check.already.receipts, "receipt")}, {count(p.check.already.trips, "trip")}.
              </p>
            ) : null}
            {p.check.emptyDrafts ? <p>{count(p.check.emptyDrafts, "empty, unfinished upload")} will be left behind.</p> : null}
            <div className="flex flex-wrap gap-4">
              {p.check.years.map((y) => (
                <div key={y.year} className="w-72 max-w-full">
                  <Totals caption={y.year} columns={[["In the backup", y]]} />
                  <Becomes year={y} financeInUse={financeInUse} />
                </div>
              ))}
            </div>
            <Problems list={p.check.problems} />
          </div>
        </Card>
      ))}
      <StepButtons busy={busy} progress={progress} back={back} next="Move now" disabled={false} onNext={onNext} />
    </>
  );
}
