import Link from "@/components/controls/link";
import { Chip } from "@/components/display/chip";
import { Refused } from "@/components/display/refused";
import { SavedMessage } from "@/components/display/saved-message";
import { MoveButtons } from "@/components/onboarding/move-buttons";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { listOffboardingSteps, type ListStep } from "@/data/access/offboarding-steps";
import { listAssignableUsers } from "@/data/access/onboarding-templates";
import { requireStaffSession } from "@/data/identity/session";
import { isPortalStep, PART_TITLES, stepParts, WHO_LABELS } from "@/data/offboarding/step-kinds";
import { moveStepAction } from "./actions";
import type { Staff, StepForm } from "@/components/onboarding/step-dialog";
import { AddStepButton, EditStepButton, RemoveStepButton } from "./step-dialog";

export const dynamic = "force-dynamic";

/** Story 26.2: the offboarding list, in its five parts. `onboarding.manage` only. */
export default async function OffboardingStepsPage() {
  const actor = actorFromSession(await requireStaffSession());
  let steps: ListStep[];
  let staff: Staff;
  try {
    steps = await listOffboardingSteps(actor);
    staff = await listAssignableUsers(actor);
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Link href="/settings/onboarding" className="w-fit text-sm font-semibold text-text underline underline-offset-4 hover:decoration-2">
          ← Steps
        </Link>
        <h2 className="m-0">Offboarding</h2>
        <p className="max-w-[62ch] text-base">The steps for someone leaving, in five parts. “If they have it” steps are left out for someone who never had one.</p>
      </div>

      {stepParts.map((part) => {
        const rows = steps.filter((s) => s.part === part);
        return (
          <section key={part} className="flex flex-col gap-3" aria-labelledby={`part-${part}`} data-testid={`offboarding-part-${part}`}>
            <div className="flex items-center justify-between gap-3">
              <h3 id={`part-${part}`} className="m-0">
                {PART_TITLES[part]}
              </h3>
              <AddStepButton part={part} title={PART_TITLES[part]} staff={staff} />
            </div>
            {rows.length ? (
              <ul className="m-0 flex list-none flex-col divide-y divide-divider rounded-(--radius-lg) border border-border bg-surface p-0 shadow-card">
                {rows.map((step, i) => (
                  <li key={step.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3" data-testid="offboarding-step">
                    <div className="flex min-w-0 flex-1 basis-60 flex-col">
                      <span className="flex flex-wrap items-center gap-2">
                        <b className="break-words text-base">{step.title}</b>
                        {step.takesBack ? <Chip>If they have it</Chip> : null}
                      </span>
                      <span className="text-sm text-text-muted">{step.who === "user" ? (step.whoName ?? "A staff member") : WHO_LABELS[step.who]}</span>
                    </div>
                    {isPortalStep(step.mark) ? (
                      <p className="text-sm text-text-muted">Part of the portal, always here</p>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <MoveButtons
                          id={step.id}
                          title={step.title}
                          canMoveUp={i > 0}
                          canMoveDown={i < rows.length - 1}
                          move={moveStepAction.bind(null, step.id)}
                          said="Step moved"
                          edges={{ first: "First of its part", last: "Last of its part" }}
                        />
                        <EditStepButton id={step.id} staff={staff} values={toForm(step)} />
                        <RemoveStepButton id={step.id} title={step.title} />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-text-muted">No steps in this part.</p>
            )}
          </section>
        );
      })}
      <SavedMessage />
    </section>
  );
}

const toForm = (s: ListStep): StepForm => ({ title: s.title, details: s.details ?? "", who: s.who, whoUserId: s.whoUserId ?? "", takesBack: s.takesBack ?? "" });
