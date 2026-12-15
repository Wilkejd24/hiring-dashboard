import Link from "next/link";
import { actorFromSession, isAccessRefused } from "@/src/access";
import { listOnboardingTemplates, type TemplateSummary } from "@/src/access/onboarding-templates";
import { requireStaffSession } from "@/src/identity/session";
import { Refused } from "../../refused";
import { SavedMessage } from "../../roles/ui";
import { NewTemplateButton, RetireRestoreButton } from "./template-controls";

export const dynamic = "force-dynamic";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Epic 8, story 8.3 (E08-REQ-14, 15, 20, 21): the onboarding checklist
 * templates, active then retired, with New template, Edit tasks, Retire and
 * Restore. `onboarding.manage` only (hiring managers and admins); anyone else
 * sees Not allowed and the refusal is recorded.
 */
export default async function OnboardingTemplatesPage() {
  const actor = actorFromSession(await requireStaffSession());
  let templates: TemplateSummary[];
  try {
    templates = await listOnboardingTemplates(actor);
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
          <h1 className="text-3xl">Onboarding</h1>
          <p className="max-w-[60ch] text-base">
            Checklists for a new staff member. When you start onboarding for someone hired, they get a copy of a template. Changing a template never changes a checklist already started.
          </p>
        </div>
        <NewTemplateButton templates={active.concat(retired).map((t) => ({ id: t.id, name: t.name }))} />
      </div>

      <TemplateList title="Active" testId="active-onboarding-templates" templates={active} empty="No active templates. Starting onboarding offers none until one is added or restored." />
      {retired.length > 0 ? (
        <TemplateList title="Retired" testId="retired-onboarding-templates" templates={retired} note="Not offered when starting onboarding. Restore one to offer it again." />
      ) : null}
      <SavedMessage />
    </section>
  );
}

function TemplateList({ title, testId, templates, empty, note }: { title: string; testId: string; templates: TemplateSummary[]; empty?: string; note?: string }) {
  return (
    <div className="flex flex-col gap-3" data-testid={testId}>
      <h2 id={`${testId}-heading`} tabIndex={-1} className="text-xl">
        {title}
      </h2>
      {note ? <p className="text-sm text-[#6d6a66]">{note}</p> : null}
      {templates.length === 0 ? (
        <p className="text-base">{empty}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-alabaster rounded-md border border-alabaster bg-white">
          {templates.map((t) => (
            <li key={t.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3" data-testid="onboarding-template-row">
              <div className="flex min-w-0 flex-col gap-1">
                <Link href={`/settings/onboarding/${t.id}`} className="break-words text-base font-bold text-charcoal underline underline-offset-4 hover:decoration-2" data-testid="onboarding-template-name">
                  {t.name}
                </Link>
                <p className="text-sm tabular-nums">
                  {plural(t.taskCount, "task", "tasks")}
                  {t.needsFileCount > 0 ? <span className="ml-2 inline-block whitespace-nowrap rounded-full border border-clay bg-porcelain px-2 py-0.5 text-xs font-semibold text-espresso">{plural(t.needsFileCount, "task needs", "tasks need")} a file</span> : null}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Link href={`/settings/onboarding/${t.id}`} className="rounded-md border border-charcoal bg-white px-3 py-1.5 text-sm font-semibold text-charcoal no-underline hover:bg-alabaster" aria-label={`Edit ${t.name}`}>
                  Edit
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
