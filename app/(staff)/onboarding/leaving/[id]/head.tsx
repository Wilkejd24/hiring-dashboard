"use client";

// The top of an offboarding: who, their last day, who runs it, how far along, and turning their access off.

import { Avatar } from "@/components/display/avatar";
import { MoreMenu, type MoreItem } from "@/components/controls/more-menu";
import type { OffboardingPage } from "@/data/access/offboarding";
import { firstNameOf } from "@/data/core/first-name";
import { longDayWords } from "@/data/hiring/onboarding-model";
import { TurnOff } from "./turn-off";

export function RunHead({ view, menu }: { view: OffboardingPage; menu: MoreItem[] }) {
  const { today, run } = view;
  const day = run.lastDay === today ? "today" : longDayWords(run.lastDay, today);
  return (
    <div className="relative flex flex-wrap items-center gap-x-5 gap-y-4 p-6 max-[759px]:p-4">
      <span className="self-start max-[759px]:hidden">
        <Avatar name={view.person.name} id={view.person.id} size={56} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1 min-[760px]:min-w-72">
        <h1 className="m-0 break-words max-[759px]:pr-12">{view.person.name}</h1>
        <p className="m-0 break-words text-sm text-text-muted max-[759px]:pr-12" data-testid="offboarding-line">
          Last day {run.lastDay === today ? "is " : ""}
          {day} · run by {firstNameOf(view.runner.name)}
          {run.endedAt ? ` · ${firstNameOf(view.person.name)} is staying` : ""}
        </p>
        {view.total > 0 ? (
          <div className="mt-2 h-2 w-full max-w-md overflow-hidden rounded-full bg-surface-sunken" role="img" aria-label={`${view.done} of ${view.total} steps done`}>
            <div className="h-full bg-sage" style={{ width: `${Math.round((view.done / view.total) * 100)}%` }} />
          </div>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-3 max-[759px]:w-full">
        {/* When the last day is already today, "Right now" below has this button. */}
        {run.sameDay || run.endedAt ? null : !view.person.active ? (
          <span className="text-sm font-semibold" data-testid="access-is-off">
            Portal access is off
          </span>
        ) : view.mayManageAccess ? (
          <TurnOff personId={view.person.id} label="Turn off portal access" look={today >= run.lastDay ? "primary" : "secondary"} />
        ) : (
          <span className="text-sm text-text-muted">Ask a Portal admin to turn off portal access.</span>
        )}
        {menu.length ? (
          <div className="max-[759px]:absolute max-[759px]:top-4 max-[759px]:right-4">
            <MoreMenu items={menu} danger={[]} />
          </div>
        ) : null}
      </div>
    </div>
  );
}
