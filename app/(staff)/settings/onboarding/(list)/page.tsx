import Link from "@/components/controls/link";
import { button as buttonClass } from "@/components/controls/styles";
import { Chip } from "@/components/display/chip";
import { EmptyState } from "@/components/display/empty-state";
import { Inbox } from "@/components/icons/icons";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { listOffboardingSteps } from "@/data/access/offboarding-steps";
import { listAssignableUsers, listOnboardingTemplates, type TemplateSummary } from "@/data/access/onboarding-templates";
import { listStaffJobs, type JobHolder } from "@/data/access/staff-jobs";
import { dueSpanWords } from "@/data/hiring/onboarding-template-model";
import { requireStaffSession } from "@/data/identity/session";
import { Refused } from "@/components/display/refused";
import { SavedMessage } from "@/components/display/saved-message";
import { NewTemplateButton, RetireRestoreButton } from "../template-controls";
import { OldGoodToKnowAnchor } from "../old-anchor";
import { WhoDoesWhat } from "./who-does-what";

export const dynamic = "force-dynamic";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Story 26.2 (and E08-REQ-14..21): the lists for someone starting and someone leaving, and who holds each job.
 * The onboarding templates are active then retired, each a row. `onboarding.manage` only; anyone else sees Not
 * allowed and the refusal is recorded.
 */
export default async function StepsPage() {
  const actor = actorFromSession(await requireStaffSession());
  let templates: TemplateSummary[];
  let leavingSteps: number;
  let holders: JobHolder[];
  let staff: { id: string; name: string }[];
  try {
    templates = await listOnboardingTemplates(actor);
    leavingSteps = (await listOffboardingSteps(actor)).length;
    holders = await listStaffJobs(actor);
    staff = await listAssignableUsers(actor);
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  const active = templates.filter((t) => !t.retiredAt);
  const retired = templates.filter((t) => t.retiredAt);

  return (
    <section className="flex flex-col gap-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h2 className="m-0">Steps</h2>
          <p className="max-w-[60ch] text-base">What happens when someone starts, and when someone leaves. Changing a list never changes one already started.</p>
        </div>
        <NewTemplateButton templates={active.concat(retired).map((t) => ({ id: t.id, name: t.name }))} />
      </div>

      <div className="flex flex-col gap-8">
        <TemplateList title="Onboarding" testId="active-onboarding-templates" templates={active} empty="No active templates. Starting onboarding offers none until one is added or restored." />
        <div className="flex flex-col gap-3" data-testid="offboarding-list">
          <h3 className="m-0">Offboarding</h3>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-(--radius-lg) border border-border bg-surface px-4 py-3 shadow-card">
            <p className="text-sm tabular-nums">{plural(leavingSteps, "step", "steps")}, from the day you know to three months later</p>
            <Link href="/settings/onboarding/offboarding" className={buttonClass({ variant: "secondary", size: "sm" })} aria-label="Change the steps of offboarding">
              Change the steps
            </Link>
          </div>
        </div>
        {retired.length > 0 ? (
          <TemplateList title="Retired" testId="retired-onboarding-templates" templates={retired} note="Not offered when starting onboarding. Restore one to offer it again." />
        ) : null}
      </div>

      <WhoDoesWhat holders={holders} staff={staff} />
      <OldGoodToKnowAnchor />
      <SavedMessage />
    </section>
  );
}

function TemplateList({ title, testId, templates, empty, note }: { title: string; testId: string; templates: TemplateSummary[]; empty?: string; note?: string }) {
  return (
    <div className="flex flex-col gap-3" data-testid={testId}>
      <h3 id={`${testId}-heading`} tabIndex={-1} className="m-0">
        {title}
      </h3>
      {note ? <p className="text-sm text-text-muted">{note}</p> : null}
      {templates.length === 0 ? (
        <div className="rounded-(--radius-lg) border border-border bg-surface shadow-card">
          <EmptyState icon={<Inbox size={20} />} title={empty} />
        </div>
      ) : (
        <ul className="flex flex-col divide-y divide-divider rounded-(--radius-lg) border border-border bg-surface shadow-card">
          {templates.map((t) => (
            <li key={t.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3" data-testid="onboarding-template-row">
              <div className="flex min-w-0 flex-col gap-1">
                <Link href={`/settings/onboarding/${t.id}`} className="break-words text-base font-bold text-text underline underline-offset-4 hover:decoration-2" data-testid="onboarding-template-name">
                  {t.name}
                </Link>
                <p className="text-sm tabular-nums">
                  {plural(t.taskCount, "step", "steps")}
                  {t.days ? `, ${dueSpanWords(t.days)}` : ""}
                  {t.needsFileCount > 0 ? <Chip variant="warning" className="ml-2">{plural(t.needsFileCount, "step needs", "steps need")} a file</Chip> : null}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Link href={`/settings/onboarding/${t.id}`} className={buttonClass({ variant: "secondary", size: "sm" })} aria-label={`Change the steps of ${t.name}`}>
                  Change the steps
                </Link>
                <RetireRestoreButton template={{ id: t.id, name: t.name, updatedAt: t.updatedAt.toISOString() }} retired={t.retiredAt !== null} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
