import Link from "@/components/controls/link";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { listOffboardings } from "@/data/access/offboarding";
import { listNewHires, type NewHires } from "@/data/access/onboarding-staff";
import { Avatar } from "@/components/display/avatar";
import { chipClass } from "@/components/display/chip";
import { EmptyState } from "@/components/display/empty-state";
import { ChevronRight, Users } from "@/components/icons/icons";
import { button } from "@/components/controls/styles";
import { StartOffboarding } from "@/components/onboarding/start-offboarding";
import { LeavingRows } from "./leaving-rows";
import { dayWords, longDayWords } from "@/data/hiring/onboarding-model";
import type { NewHireRow } from "@/data/hiring/onboarding-staff";
import { can } from "@/data/identity/permissions";
import { requireStaffSession } from "@/data/identity/session";
import { Refused } from "@/components/display/refused";

export const dynamic = "force-dynamic";

/**
 * Story 20.2, New hires: everyone hired with a start date whose onboarding is not cancelled, soonest start first, each
 * with one next step. Those past 90 days, or with everything done after their start, are under Finished.
 *
 * Story 26.5: for Portal admins, and whoever runs an offboarding, the page is "Starting and leaving". Everyone else sees
 * it as above, with no hint that there is more.
 */
export default async function NewHiresPage() {
  const staff = await requireStaffSession();
  const actor = actorFromSession(staff);
  let hires: NewHires | null = null;
  try {
    hires = await listNewHires(actor);
  } catch (error) {
    if (!isAccessRefused(error)) throw error;
  }
  const { runs, admin, today } = await listOffboardings(actor);
  const leaving = admin || runs.length > 0;
  if (!hires && !leaving) return <Refused />;
  const manages = can(staff, "onboarding.manage");
  const starting = hires?.current ?? [];
  const under = runs.filter((r) => !r.finished);
  const over = runs.filter((r) => r.finished);
  const finished = (hires?.finished.length ?? 0) + over.length;
  const none = starting.length === 0 && under.length === 0;
  return (
    <section className="flex flex-col gap-6" data-testid="new-hires">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1>{leaving ? "Starting and leaving" : "New hires"}</h1>
          {admin ? <StartOffboarding label="Someone is leaving" /> : null}
        </div>
        {/* On a laptop these sit in the menu; a phone's tab bar has no room for them. */}
        {manages ? (
          <p className="m-0 flex flex-wrap gap-x-5 min-[760px]:hidden" data-testid="onboarding-settings-links">
            <Link href="/settings/onboarding" className="inline-flex min-h-11 items-center text-sm font-semibold text-accent">
              Checklists
            </Link>
            <Link href="/settings/onboarding/good-to-know" className="inline-flex min-h-11 items-center text-sm font-semibold text-accent">
              Good to know
            </Link>
          </p>
        ) : null}
      </div>
      {!leaving ? (
        starting.length > 0 ? (
          <Rows rows={starting} today={today} manages={manages} testId="new-hires-current" />
        ) : (
          <Nothing title="No one is starting right now." hint="Someone shows here once they are marked Hired with a start date." />
        )
      ) : none ? (
        <Nothing
          title="No one is starting or leaving right now."
          hint={`Someone starting shows here once they are marked Hired with a start date.${admin ? " If someone is leaving, press the button above and the portal walks you through it." : ""}`}
        />
      ) : (
        <>
          {hires ? (
            <section className="flex flex-col gap-2.5" aria-labelledby="starting-title">
              <h2 id="starting-title" className="m-0">
                Starting
              </h2>
              {starting.length > 0 ? <Rows rows={starting} today={today} manages={manages} testId="new-hires-current" /> : <p className="m-0 text-sm text-text-muted">No one is starting right now.</p>}
            </section>
          ) : null}
          <section className="flex flex-col gap-2.5" aria-labelledby="leaving-title">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <h2 id="leaving-title" className="m-0">
                Leaving
              </h2>
              {admin ? <p className="m-0 text-sm text-text-muted">Only Portal admins see this part</p> : null}
            </div>
            {under.length > 0 ? <LeavingRows rows={under} today={today} testId="leaving-current" /> : <p className="m-0 text-sm text-text-muted">No one is leaving right now.</p>}
          </section>
        </>
      )}
      {finished > 0 ? (
        <details className="group flex flex-col gap-3" data-testid="new-hires-finished">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-base font-semibold [&::-webkit-details-marker]:hidden">
            <span className="transition-transform group-open:rotate-90">
              <ChevronRight size={16} />
            </span>
            Finished ({finished})
          </summary>
          <div className="mt-2 flex flex-col gap-3">
            {hires && hires.finished.length > 0 ? <Rows rows={hires.finished} today={today} manages={manages} testId="new-hires-finished-rows" /> : null}
            {over.length > 0 ? <LeavingRows rows={over} today={today} testId="leaving-finished" /> : null}
          </div>
        </details>
      ) : null}
    </section>
  );
}

function Nothing({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="rounded-(--radius-lg) border border-border bg-surface shadow-card" data-testid="new-hires-empty">
      <EmptyState icon={<Users size={20} />} title={title} hint={hint} />
    </div>
  );
}

function Rows({ rows, today, manages, testId }: { rows: NewHireRow[]; today: string; manages: boolean; testId: string }) {
  return (
    <ul className="m-0 list-none divide-y divide-divider rounded-(--radius-lg) border border-border bg-surface p-0 shadow-card" data-testid={testId}>
      {rows.map((r) => (
        <li
          key={r.applicationId}
          className="relative grid items-center gap-x-4 gap-y-1.5 px-5 py-3.5 hover:bg-surface-subtle max-[759px]:px-4 min-[900px]:grid-cols-[minmax(0,1.5fr)_minmax(0,0.6fr)_minmax(0,1.5fr)]"
          data-testid="new-hire-row"
        >
          <div className="flex min-w-0 items-center gap-3">
            <Avatar name={r.name} id={r.personId} size={40} />
            <div className="min-w-0">
              {/* The link covers the whole row. */}
              <Link href={`/onboarding/${r.applicationId}`} prefetch={false} className="break-words font-semibold text-text no-underline after:absolute after:inset-0 after:content-[''] hover:underline">
                {r.name}
              </Link>
              <p className="m-0 break-words text-sm text-text-muted">
                {r.roleTitle} · {r.startDate < today ? "started" : "starts"} {longDayWords(r.startDate, today)}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm max-[899px]:pl-[52px]">
            <span className="text-text-muted" data-testid="new-hire-done">
              {r.next.kind === "start" ? "Not started" : r.total === 0 ? "No checklist" : `${r.done} of ${r.total} done`}
            </span>
            {r.late.length > 0 ? (
              <span className={chipClass("danger")} data-testid="new-hire-late">
                {r.late.length} late
              </span>
            ) : null}
          </div>
          <div className="min-w-0 text-sm max-[899px]:pl-[52px] min-[900px]:justify-self-end min-[900px]:text-right">
            {r.late.length > 0 ? (
              <p className="m-0 break-words text-danger-text" data-testid="new-hire-late-tasks">
                Late: {r.late[0]}
                {r.late.length > 1 ? ` and ${r.late.length - 1} more` : ""}
              </p>
            ) : null}
            <NextStepLine row={r} today={today} manages={manages} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function NextStepLine({ row, today, manages }: { row: NewHireRow; today: string; manages: boolean }) {
  const { next } = row;
  if (row.finished) return null;
  if (next.kind === "start" || next.kind === "welcome") {
    const words = next.kind === "start" ? "Start onboarding" : "Send welcome";
    return manages ? (
      // Drawn as a button; the row's link is what is pressed, and nothing is sent from here.
      <span className={button({ variant: "secondary", size: "sm" })} data-testid="new-hire-next">
        {words}
      </span>
    ) : (
      <p className="m-0 text-text-muted" data-testid="new-hire-next">
        {next.kind === "start" ? "Onboarding not started" : "Welcome not sent"}
      </p>
    );
  }
  return (
    <p className="m-0 break-words text-text-muted" data-testid="new-hire-next">
      {next.kind === "task" ? `Next: ${next.title}, due ${dayWords(next.dueDate, today)}` : "Nothing left to do"}
    </p>
  );
}
