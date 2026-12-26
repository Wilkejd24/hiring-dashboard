"use client";

// The move's second step: who each person from the old app is in the portal.

import { Card } from "@/components/display/card";
import type { PortalChoice } from "@/data/access/receipts-move";
import type { OldPerson } from "@/data/receipts/move/wire";
import { inputClass } from "@/components/controls/styles";
import type { Progress } from "./move-types";
import { count } from "./move-wording";
import { StepButtons } from "./step-buttons";

type Props = {
  withRecords: OldPerson[];
  people: PortalChoice[];
  who: Record<string, string>;
  onWho: (who: Record<string, string>) => void;
  /** Names of portal people chosen for two people. */
  doubled: string[];
  busy: string;
  progress: Progress | null;
  back: () => void;
  disabled: boolean;
  onNext: () => void;
};

export function WhoIsWhoStep({ withRecords, people, who, onWho, doubled, busy, progress, back, disabled, onNext }: Props) {
  return (
    <Card title="Who is who">
      <div className="flex max-w-[70ch] flex-col gap-3">
        <p>Choose who each person from the old app is in the portal. Their receipts and trips go to that person.</p>
        <ul className="flex flex-col">
          {withRecords.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-4 border-t border-divider py-3 first:border-t-0 max-[759px]:flex-col max-[759px]:items-stretch max-[759px]:gap-2">
              <span className="flex min-w-0 flex-col">
                <span className="font-semibold">{p.name || p.email || "No name"}</span>
                <span className="break-words text-sm text-text-muted">
                  {[p.email, count(p.receipts.length, "receipt"), count(p.trips.length, "trip")].filter(Boolean).join(" · ")}
                </span>
              </span>
              <select
                className={`${inputClass} w-72 max-w-full max-[759px]:w-full`}
                aria-label={`${p.name || p.email || "No name"} is`}
                value={who[p.id] ?? ""}
                onChange={(e) => onWho({ ...who, [p.id]: e.target.value })}
              >
                <option value="">Leave out for now</option>
                {people.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.email}){u.active ? "" : ", can't sign in"}
                  </option>
                ))}
              </select>
            </li>
          ))}
        </ul>
        {withRecords.length === 0 ? <p>This backup has no receipts or trips.</p> : null}
        {doubled.length ? <p className="text-sm font-semibold">{doubled.join(", ")} is chosen more than once. Both people’s records will go to them.</p> : null}
        <StepButtons busy={busy} progress={progress} back={back} next="Check before moving" disabled={disabled} onNext={onNext} />
      </div>
    </Card>
  );
}
