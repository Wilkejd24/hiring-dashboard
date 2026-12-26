"use client";

// The move's last step: the old app and the portal side by side.

import { Card } from "@/components/display/card";
import { secondaryButton } from "@/components/controls/styles";
import type { Compared } from "./move-types";
import { count } from "./move-wording";
import { Problems } from "./problems";
import { Totals } from "./year-totals";

type Props = {
  compared: Compared;
  /** How many people in the backup have records, and how many of them were chosen. */
  withRecords: number;
  chosen: number;
  onStartAgain: () => void;
};

export function CompareStep({ compared, withRecords, chosen, onStartAgain }: Props) {
  return (
    <>
      <Card title="Compare">
        <div className="flex max-w-[60ch] flex-col gap-2" role="status">
          {compared.every((p) => p.compare.same) ? (
            <p className="font-semibold">Everything is the same: the old app and the portal match, and every file opens.</p>
          ) : (
            <p className="font-semibold">Something is not the same. It is named below.</p>
          )}
          {withRecords > chosen ? <p>{count(withRecords - chosen, "person", "people")} left out for now. Choose the same backup again to move them.</p> : null}
        </div>
      </Card>
      {compared.map((p) => (
        <Card key={p.old.id} title={p.portal.name}>
          <div className="flex flex-col gap-3">
            <p>
              Added {count(p.moved.receipts, "receipt")}, {count(p.moved.files, "file")}, {count(p.moved.trips, "trip")} and {count(p.moved.usualTrips, "usual trip")}.
            </p>
            <div className="flex flex-wrap gap-4">
              {p.compare.years.map((y) => (
                <div key={y.year} className="w-80 max-w-full">
                  <Totals
                    caption={y.year}
                    columns={[
                      ["Old app", y.old],
                      ["Portal", y.new],
                    ]}
                  />
                </div>
              ))}
            </div>
            {p.compare.same ? <p className="text-sm text-text-muted">The same.</p> : <Problems title="Not the same" list={p.compare.differences} />}
            <Problems list={p.moved.problems} />
          </div>
        </Card>
      ))}
      <button
        type="button"
        className={`${secondaryButton} self-start`}
        onClick={onStartAgain}
      >
        Start again
      </button>
    </>
  );
}
