// The "Properties" panel of the Overview tab: the facts at a glance.

import { Card } from "@/components/display/card";
import type { ApplicationProfile } from "@/data/access/candidates";
import { formatPhone } from "@/data/core/phone";
import { voteBodies, voteBodyLabel, voteOutcomeLabel } from "@/data/hiring/vote-model";
import { dayCount, formatDay } from "@/components/formatting/format";
import { AddressLines } from "./address-lines";

export function PropertiesCard({ app, now }: { app: ApplicationProfile; now: Date }) {
  return (
    <Card
      data-testid="side-panel"
      className="min-[1280px]:sticky min-[1280px]:top-20 min-[1280px]:z-10"
      title={
        <>
          <span className="min-[1280px]:hidden">At a glance</span>
          <span className="hidden min-[1280px]:inline">Properties</span>
        </>
      }
    >
      <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2 text-sm">
        {app.contactPhone && app.person.phone && app.contactPhone !== app.person.phone ? (
          <>
            <dt className="text-text-muted">Phone on application</dt>
            <dd data-testid="phone-on-application">{formatPhone(app.contactPhone)}</dd>
          </>
        ) : null}
        {app.address ? (
          <>
            <dt className="text-text-muted">Address</dt>
            <dd className="break-words" data-testid="side-address">
              <AddressLines lines={app.address} />
            </dd>
          </>
        ) : null}
        <dt className="text-text-muted" data-testid="origin-badge">
          {app.origin === "applied" ? "Applied" : "Added"}
        </dt>
        <dd data-testid="side-applied">
          {formatDay(app.createdAt)} <span className="text-text-muted">· {dayCount(Math.max(0, Math.floor((now.getTime() - app.createdAt.getTime()) / 86_400_000)))} ago</span>
        </dd>
        <dt className="text-text-muted">Source</dt>
        <dd>{app.source ?? <span className="text-text-muted">None</span>}</dd>
        {app.votes.committee || app.votes.consistory ? (
          <>
            <dt className="hidden text-text-muted min-[1280px]:block">Votes</dt>
            <dd className="hidden min-[1280px]:block">
              {voteBodies
                .filter((b) => app.votes[b])
                .map((b) => `${voteBodyLabel(b)}: ${voteOutcomeLabel(app.votes[b]!.outcome)}`)
                .join(" · ")}
            </dd>
          </>
        ) : null}
        {app.steps.some((v) => !v.later || v.candidateStepId) ? (
          <>
            <dt className="text-text-muted">Steps</dt>
            <dd data-testid="side-steps">
              {app.steps.filter((v) => v.state === "completed").length} of {app.steps.filter((v) => !v.later || v.candidateStepId).length} done
            </dd>
          </>
        ) : null}
      </dl>
    </Card>
  );
}
