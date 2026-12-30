"use client";

// The card that says who sees this offboarding.

import { Avatar } from "@/components/display/avatar";
import { Card } from "@/components/display/card";
import { button } from "@/components/controls/styles";
import { ErrorBox } from "@/components/forms/form-messages";
import type { Named, OffboardingPage } from "@/data/access/offboarding";
import { churchDate } from "@/data/core/church-date";
import { firstNameOf } from "@/data/core/first-name";
import { monthDayWords } from "@/data/hiring/onboarding-model";
import { showStepsAction } from "./actions";
import { useRunAct } from "./use-run-act";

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

/** Story 26.8: the others who have a step, before and after they are shown it. */
function Others({ view }: { view: OffboardingPage }) {
  const { act, pending, error } = useRunAct();
  const { shownAt } = view.run;
  if (view.others.length === 0) return null;
  const first = firstNameOf(view.person.name);
  return (
    <div className="flex flex-col gap-2 border-t border-divider pt-3" data-testid="who-has-steps">
      <p className="m-0 text-sm font-semibold">{shownAt ? "These people see their own steps" : "These people don’t know yet"}</p>
      <PeopleList people={view.others} />
      {shownAt ? (
        <p className="m-0 text-sm text-text-muted">On their Home, since {monthDayWords(churchDate(shownAt), view.today)}.</p>
      ) : view.run.endedAt ? null : (
        <>
          <button type="button" className={`${button({ variant: "secondary" })} min-h-11 self-start`} disabled={pending} onClick={() => act(() => showStepsAction(view.run.id), "They see their steps now")}>
            {pending ? "Saving…" : "Show them their steps"}
          </button>
          <p className="m-0 text-sm text-text-muted">They’ll see {first}’s name and their own steps on Home. No email goes out.</p>
          {error ? <ErrorBox>{error}</ErrorBox> : null}
        </>
      )}
    </div>
  );
}

export function WhoCanSee({ view }: { view: OffboardingPage }) {
  return (
    <Card title="Who can see this" data-testid="who-can-see">
      <div className="flex flex-col gap-3">
        <p className="m-0 text-sm">Portal admins, and whoever runs it. {firstNameOf(view.person.name)} never sees it.</p>
        <PeopleList people={view.seers} />
        <Others view={view} />
      </div>
    </Card>
  );
}
