import type { Metadata } from "next";
import { actorFromSession, isAccessRefused } from "@/src/access";
import { getCommunicationsSetup, type CommunicationsSetup } from "@/src/access/communications-settings";
import { requireStaffSession } from "@/src/identity/session";
import { Refused } from "../../refused";
import { SavedMessage } from "../../roles/ui";
import { DesignSite } from "./design-site";
import { OpenTo } from "./open-to";
import { PlaceList } from "./places";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Communications · Settings" };

/** Story 22.1: who Communications is open to, its places and the weeks per level. */
export default async function CommunicationsSettingsPage() {
  const actor = actorFromSession(await requireStaffSession());
  let data: CommunicationsSetup;
  try {
    data = await getCommunicationsSetup(actor);
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <h1>Communications</h1>
        <p className="max-w-[60ch] text-base">Who can see the plan, the design team’s site, the places things go out, and how many weeks each level gets.</p>
      </div>
      <OpenTo openTo={data.openTo} />
      <DesignSite url={data.designUrl} />
      <h2 className="m-0">Places</h2>
      <p className="max-w-[60ch] text-sm text-text-muted">Changes here apply to what you add or re-date from now on. What is already on the plan stays.</p>
      <PlaceList places={data.places} />
      <SavedMessage />
    </section>
  );
}
