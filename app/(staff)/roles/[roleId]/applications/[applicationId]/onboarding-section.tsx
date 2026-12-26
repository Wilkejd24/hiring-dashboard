import Link from "@/components/controls/link";
import { Card } from "@/components/display/card";
import type { OnboardingView } from "@/data/hiring/onboarding-view";
import { button } from "@/components/controls/styles";
import { formatChurchDate } from "@/components/formatting/format";

/**
 * Story 20.2: the Hired profile's short onboarding summary (start date, done and late counts). The work itself is on
 * the person page under Onboarding, so there is one place for it.
 */
export function OnboardingSection({ view, applicationId, firstName }: { view: OnboardingView; applicationId: string; firstName: string }) {
  const { total, done } = view.readiness;
  const late = view.tasks.filter((t) => t.overdue).length;
  return (
    <Card title="Onboarding" id="onboarding" data-testid="onboarding-section">
      <p className="m-0 text-sm text-text-muted" data-testid="onboarding-start">
        Starts {formatChurchDate(view.startDate)}
      </p>
      {view.status === "not_started" ? (
        <p className="m-0 mt-1 text-base">Onboarding hasn&apos;t been started for {firstName}.</p>
      ) : (
        <p className="m-0 mt-1 text-base" data-testid="onboarding-readout">
          {view.status === "cancelled" ? "Cancelled · " : ""}
          {done} of {total} done
          {view.status === "active" && late > 0 ? <b className="text-danger-text"> · {late} late</b> : null}
        </p>
      )}
      <Link href={`/onboarding/${applicationId}`} className={`${button({ variant: "secondary" })} mt-3`} data-testid="onboarding-open">
        Open onboarding
      </Link>
    </Card>
  );
}
