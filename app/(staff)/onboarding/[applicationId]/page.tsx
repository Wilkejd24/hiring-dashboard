import Link from "@/components/controls/link";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { listMessageTemplates } from "@/data/access/messages";
import { getNewHire, type NewHire } from "@/data/access/onboarding-staff";
import { getGiven, type GivenView } from "@/data/access/onboarding-given";
import { seesLeaving } from "@/data/access/offboarding-nav";
import { errorFields } from "@/data/core/log";
import { LIMITED_RULE } from "@/data/access/role-limit";
import { can } from "@/data/identity/permissions";
import { requireStaffSession } from "@/data/identity/session";
import { Refused } from "@/components/display/refused";
import { SavedMessage } from "@/components/display/saved-message";
import { OnboardingSubmissions } from "./onboarding-submissions";
import { PersonView } from "./person-view";

export const dynamic = "force-dynamic";

/**
 * Story 20.2, one new hire: the head, the four phases, the tasks by phase and their side. Someone who may not see the
 * hire gets the same answer as for a hire who does not exist.
 */
export default async function NewHirePage({ params }: { params: Promise<{ applicationId: string }> }) {
  const { applicationId } = await params;
  const staff = await requireStaffSession();
  const actor = actorFromSession(staff);
  let hire: NewHire | null;
  try {
    hire = await getNewHire(actor, applicationId);
  } catch (error) {
    if (!isAccessRefused(error)) throw error;
    if (error.rule !== LIMITED_RULE) return <Refused />;
    hire = null;
  }
  if (!hire) return <NoSuchHire />;
  const writes = !hire.invitedOnly && !hire.archived;
  const sends = writes && can(staff, "message.send") && Boolean(hire.email);
  const templates = sends ? await listMessageTemplates(actor) : [];
  // Story 26.10: a read that fails says so in its own place and takes nothing else with it.
  let given: GivenView | "failed" | null = null;
  if (!hire.invitedOnly && can(staff, "onboarding.manage")) {
    try {
      given = await getGiven(actor, applicationId);
    } catch (error) {
      console.error("onboarding.given_failed", errorFields(error));
      given = "failed";
    }
  }
  // Only for someone who may open it (story 19.22): onboarding alone does not bring the candidate.
  const profile = can(staff, "candidate.view") ? `/roles/${hire.roleId}/applications/${hire.applicationId}` : null;
  // What the menu calls the list: only who sees leavings is told there are any.
  const listName = (await seesLeaving(actor).catch(() => false)) ? "Starting and leaving" : "New hires";
  return (
    <>
      <PersonView
        listName={listName}
        hire={hire}
        userId={staff.userId}
        canManage={writes && can(staff, "onboarding.manage")}
        canTickOwn={writes}
        canSend={sends}
        templates={templates}
        given={given}
        profileHref={profile}
      >
        {hire.invitedOnly ? null : <OnboardingSubmissions actor={actor} applicationId={hire.applicationId} documentsHref={profile && `${profile}?tab=application`} />}
      </PersonView>
      <SavedMessage />
    </>
  );
}

function NoSuchHire() {
  return (
    <section className="flex flex-col gap-4" data-testid="not-available">
      <h1>Not available</h1>
      <p className="text-base">This new hire isn&apos;t available.</p>
      <p>
        <Link href="/onboarding" className="font-semibold text-accent underline underline-offset-4">
          Back to New hires
        </Link>
      </p>
    </section>
  );
}
