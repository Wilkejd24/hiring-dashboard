"use client";

// The card that says who sees this offboarding.

import { Avatar } from "@/components/display/avatar";
import { Card } from "@/components/display/card";
import type { Named, OffboardingPage } from "@/data/access/offboarding";
import { firstNameOf } from "@/data/core/first-name";

export function PeopleList({ people }: { people: Named[] }) {
  return (
    <ul className="m-0 flex list-none flex-col gap-2 p-0">
      {people.map((p) => (
        <li key={p.id} className="flex items-center gap-2 text-sm">
          <Avatar name={p.name} id={p.id} size={28} />
          <span className="min-w-0 break-words">
            {p.name}
            {p.job ? <span className="text-text-muted"> · {p.job}</span> : null}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function WhoCanSee({ view }: { view: OffboardingPage }) {
  return (
    <Card title="Who can see this" data-testid="who-can-see">
      <div className="flex flex-col gap-3">
        <p className="m-0 text-sm">Portal admins, and whoever runs it. {firstNameOf(view.person.name)} never sees it.</p>
        <PeopleList people={view.seers} />
      </div>
    </Card>
  );
}
