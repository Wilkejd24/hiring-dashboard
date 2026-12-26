import type { Metadata } from "next";
import { actorFromSession, isAccessRefused } from "@/src/access";
import { getTimeOffSetup, type TimeOffSetup } from "@/src/access/time-off-setup";
import { requireStaffSession } from "@/src/identity/session";
import { Refused } from "../../refused";
import { SavedMessage } from "../../roles/ui";
import { SetupForm } from "./setup-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Time off · Settings" };

/** Story 24.1: who answers requests for time off. `time_off.set_up` only. */
export default async function TimeOffSettingsPage() {
  const actor = actorFromSession(await requireStaffSession());
  let setup: TimeOffSetup;
  try {
    setup = await getTimeOffSetup(actor);
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <h1>Time off</h1>
        <p className="m-0 max-w-[60ch] text-base">One person answers everyone’s requests, with a backup.</p>
      </div>
      <SetupForm key={`${setup.approver?.id}-${setup.backup?.id}`} setup={setup} />
      <SavedMessage />
    </section>
  );
}
