"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { Avatar } from "@/components/display/avatar";
import { ChevronRight } from "@/components/icons/icons";
import { button } from "@/components/controls/styles";
import type { PersonYear, Stretch } from "@/data/access/time-off-everyone";
import { daysWords } from "@/data/time-off/model";
import { shortWords } from "@/data/time-off/month";
import { useSave } from "@/components/forms/use-save";
import { announceSaved } from "@/components/display/saved-message";
import { Dialog } from "@/components/dialogs/dialog";
import type { Correcting } from "./add-sheet";
import { removeAddedAction } from "./change-actions";
import { Problem } from "./problem";

const AddSheet = dynamic(() => import("./add-sheet").then((m) => m.AddSheet));

/** Story 24.3: each person's days of one year. A row opens theirs, where what was added can be corrected. */
export function ByPerson({ people, today, year }: { people: PersonYear[]; today: string; year: string }) {
  const [shown, setShown] = useState<string | null>(null);
  const [correcting, setCorrecting] = useState<Correcting | null>(null);
  const person = people.find((p) => p.id === shown);
  return (
    <>
      <ul className="m-0 list-none divide-y divide-divider overflow-hidden rounded-(--radius-lg) border border-border bg-surface p-0 shadow-card">
        {people.map((p) => (
          <li key={p.id} data-testid="time-off-person">
            <button type="button" className="flex min-h-14 w-full items-center gap-3 px-5 py-2.5 text-left hover:bg-surface-subtle max-[759px]:px-4" onClick={() => setShown(p.id)}>
              <Avatar name={p.name} id={p.id} />
              <span className="flex min-w-0 flex-1 flex-col min-[760px]:flex-row min-[760px]:items-center min-[760px]:gap-6">
                <span className="font-semibold break-words min-[760px]:w-52 min-[760px]:shrink-0">{p.name}</span>
                <span className="text-sm text-text-muted">{p.days.filter((d) => !d.asked).map(shortWords).join(" · ") || "Waiting for an answer"}</span>
              </span>
              <ChevronRight size={16} className="shrink-0 text-text-faint" />
            </button>
          </li>
        ))}
      </ul>
      <Dialog open={!!person} onClose={() => setShown(null)} title={person ? `${person.name}, ${year}` : ""} testId="person-time-off">
        {person ? (
          <ul className="m-0 list-none divide-y divide-divider p-0">
            {person.days.map((d) => (
              <Day
                key={d.id}
                d={d}
                today={today}
                onChange={() => {
                  setShown(null);
                  setCorrecting({ id: d.id, stamp: d.stamp, personId: person.id, name: person.name, first: d.first, last: d.last, part: d.part });
                }}
              />
            ))}
          </ul>
        ) : null}
      </Dialog>
      {correcting ? <AddSheet key={correcting.stamp} open today={today} editing={correcting} onClose={() => setCorrecting(null)} /> : null}
    </>
  );
}

function Day({ d, today, onChange }: { d: Stretch; today: string; onChange: () => void }) {
  const { save, pending, error, clear } = useSave();
  const days = daysWords(d, today);
  const how = d.asked ? "Waiting for an answer" : !d.by ? "Yes" : d.added ? `Added by ${d.by}` : `Yes from ${d.by}`;
  return (
    <li className="flex flex-col gap-2 py-3" data-testid="person-day">
      <div>
        <p className="m-0 font-semibold break-words">{days}</p>
        <p className="m-0 text-sm text-text-muted">{how}</p>
        {d.note ? <p className="m-0 text-sm break-words whitespace-pre-line text-text-muted">“{d.note}”</p> : null}
      </div>
      {d.added ? (
        <div className="flex gap-2">
          <button type="button" className={`${button({ variant: "secondary" })} flex-1`} onClick={onChange}>
            Change the days<span className="sr-only">, {days}</span>
          </button>
          <button type="button" className={`${button({ variant: "secondary" })} flex-1`} disabled={pending} onClick={() => save(() => removeAddedAction(d.id, d.stamp), null, () => announceSaved("Removed"))}>
            Remove<span className="sr-only">, {days}</span>
          </button>
        </div>
      ) : null}
      {error ? <Problem error={error} onReload={clear} /> : null}
    </li>
  );
}
