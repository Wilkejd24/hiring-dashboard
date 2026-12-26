import type { Metadata } from "next";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { getDeadlines } from "@/data/access/communications-settings";
import type { Deadlines } from "@/data/communications/deadlines";
import { requireStaffSession } from "@/data/identity/session";
import { Refused } from "@/components/display/refused";
import { SavedMessage } from "@/components/display/saved-message";
import { SettingHeading } from "../../setting-heading";
import { DeadlinesForm } from "../deadlines";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Deadlines · Settings" };

/** Story 22.12: how early staff ask. `communications.manage` only. */
export default async function DeadlinesPage() {
  const actor = actorFromSession(await requireStaffSession());
  let data: Deadlines;
  try {
    data = await getDeadlines(actor);
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  return (
    <section className="flex flex-col gap-4">
      <SettingHeading name="Deadlines">How early staff need to ask, counted back from the day it’s needed. A late request can still be sent.</SettingHeading>
      <DeadlinesForm start={data} />
      <SavedMessage />
    </section>
  );
}
