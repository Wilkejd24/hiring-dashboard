import { BeforeYoureDone } from "@/components/receipts/leaving";
import Link from "@/components/controls/link";
import { button } from "@/components/controls/styles";
import { ActionRow } from "@/components/display/action-row";
import { StartOffboarding } from "@/components/onboarding/start-offboarding";
import { actorFromSession } from "@/data/access";
import { getPersonOffboarding } from "@/data/access/offboarding";
import { errorFields } from "@/data/core/log";
import type { StaffSession } from "@/data/identity/session";

const card = "rounded-(--radius-lg) border border-border bg-surface shadow-card";

/**
 * Story 26.7: under the name of someone whose access is off. With an offboarding, one line, since what they left is a
 * step on it: nothing is listed twice. Without one, "Before you're done" as ever, and the offer to start one.
 */
export async function LeftBehind({ staff, personId, firstName }: { staff: StaffSession; personId: string; firstName: string }) {
  let run: Awaited<ReturnType<typeof getPersonOffboarding>> = null;
  let read = true;
  try {
    run = await getPersonOffboarding(actorFromSession(staff), personId);
  } catch (error) {
    console.error("offboarding line failed", errorFields(error));
    read = false;
  }
  if (run) {
    return (
      <div className={card} data-testid="offboarding-line">
        <ActionRow title={`Offboarding, ${run.done} of ${run.total} done`} line={`What ${firstName} left in the portal is on that page too.`}>
          <Link href={`/onboarding/leaving/${run.id}`} className={`${button({ variant: "secondary" })} min-h-11`}>
            Open<span className="sr-only"> their offboarding</span>
          </Link>
        </ActionRow>
      </div>
    );
  }
  return (
    <>
      <BeforeYoureDone staff={staff} userId={personId} />
      {read && personId !== staff.userId ? (
        <div className={card}>
          <ActionRow title="Keys, email and the rest" line="Offboarding lists what to collect and turn off, and takes these in too.">
            <StartOffboarding label="Start offboarding" personId={personId} />
          </ActionRow>
        </div>
      ) : null}
    </>
  );
}
