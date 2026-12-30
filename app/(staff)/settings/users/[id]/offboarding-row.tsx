import Link from "@/components/controls/link";
import { button } from "@/components/controls/styles";
import { ActionRow } from "@/components/display/action-row";
import { StartOffboarding } from "@/components/onboarding/start-offboarding";
import { actorFromSession } from "@/data/access";
import { getPersonOffboarding } from "@/data/access/offboarding";
import { errorFields } from "@/data/core/log";
import type { StaffSession } from "@/data/identity/session";

/**
 * Story 26.4: the offboarding line beside turning access off. Read apart from the rest of the page, so that the button
 * never waits for it or fails with it.
 */
export async function OffboardingRow({ staff, personId }: { staff: StaffSession; personId: string }) {
  let run: Awaited<ReturnType<typeof getPersonOffboarding>>;
  try {
    run = await getPersonOffboarding(actorFromSession(staff), personId);
  } catch (error) {
    console.error("offboarding row failed", errorFields(error));
    return <p className="px-5 py-4 text-sm max-[759px]:px-4">Couldn’t load their offboarding. Reload the page.</p>;
  }
  return run ? (
    <ActionRow title={`Offboarding, ${run.done} of ${run.total} done`} line="Last day, what to collect, what to turn off, and who does it.">
      <Link href={`/onboarding/leaving/${run.id}`} className={`${button({ variant: "secondary" })} min-h-11`}>
        Open<span className="sr-only"> their offboarding</span>
      </Link>
    </ActionRow>
  ) : (
    <ActionRow title="Offboarding" line="Last day, what to collect, what to turn off, and who does it.">
      <StartOffboarding label="Start offboarding" personId={personId} />
    </ActionRow>
  );
}
